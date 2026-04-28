const DEMOS = [
  {
    id: "defense-radio",
    label: "Defense: Radio removal",
    filename: "defense_radio_transceiver_remove.xml",
    path: "examples/defense_radio_transceiver_remove.xml",
  },
  {
    id: "defense-cooling",
    label: "Defense: Cooling description",
    filename: "defense_armored_vehicle_cooling_description.xml",
    path: "examples/defense_armored_vehicle_cooling_description.xml",
  },
  {
    id: "rail-door",
    label: "Rail: Door fault isolation",
    filename: "rail_door_fault_isolation.xml",
    path: "examples/rail_door_fault_isolation.xml",
  },
];

const form = document.getElementById('uploadForm');
const fileInput = document.getElementById('fileInput');
const statusEl = document.getElementById('status');
const viewer = document.getElementById('viewer');
const clearBtn = document.getElementById('clearBtn');
const demoBtn = document.getElementById('demoBtn');
const demoSelect = document.getElementById('demoSelect');
const copyDmcBtn = document.getElementById('copyDmcBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');
const rawOutput = document.getElementById('rawOutput');

let currentData = null;
let currentRawMode = 'json';

function activateTab(targetId) {
  document.querySelectorAll('.tab').forEach((item) => {
    item.classList.toggle('active', item.dataset.target === targetId);
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== targetId);
  });
}

function setStatus(message, type = '') {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`;
}

function tagName(el) {
  return (el.localName || el.nodeName).toLowerCase();
}

function allElements(root) {
  return [root.documentElement, ...Array.from(root.getElementsByTagName('*'))].filter(Boolean);
}

function textOf(el) {
  return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
}

function attrsToText(el) {
  return Array.from(el.attributes || []).map((attr) => `${attr.name}=${attr.value}`).join(', ');
}

function findFirst(root, names) {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  return allElements(root).find((el) => wanted.has(tagName(el))) || null;
}

function firstText(root, names) {
  return textOf(findFirst(root, names));
}

function collectTextBlocks(root, names, limit = 20) {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  return allElements(root)
    .filter((el) => wanted.has(tagName(el)))
    .map(textOf)
    .filter(Boolean)
    .slice(0, limit);
}

function dmCodeFields() {
  return [
    ['modelIdentCode', 'Model'],
    ['systemCode', 'System'],
    ['subSystemCode', 'Subsys'],
    ['subSubSystemCode', 'Sub-sub'],
    ['assyCode', 'Assy'],
    ['disassyCode', 'Disassy'],
    ['disassyCodeVariant', 'Disassy var'],
    ['infoCode', 'Info'],
    ['infoCodeVariant', 'Info var'],
    ['itemLocationCode', 'Location'],
  ];
}

function dmCodeData(el) {
  if (!el) return { compact: '', details: '', parts: [] };

  const parts = [];
  const values = [];
  dmCodeFields().forEach(([key, label]) => {
    const value = el.getAttribute(key);
    if (value) {
      values.push(value);
      parts.push({ key, label, value });
    }
  });

  return { compact: values.join('-'), details: attrsToText(el), parts };
}

function issueDateData(root) {
  const el = findFirst(root, ['issueDate']);
  if (!el) return '';
  const year = el.getAttribute('year');
  const month = el.getAttribute('month');
  const day = el.getAttribute('day');
  return year && month && day ? `${year}-${month}-${day}` : attrsToText(el);
}

function collectRequirements(root, sectionName) {
  const section = findFirst(root, [sectionName]);
  if (!section) return [];
  return Array.from(section.getElementsByTagName('*'))
    .filter((el) => tagName(el) === 'reqcond')
    .map(textOf)
    .filter(Boolean);
}

function collectSteps(root) {
  return allElements(root)
    .filter((el) => ['proceduralstep', 'proceduralstep1', 'step'].includes(tagName(el)))
    .map(textOf)
    .filter(Boolean)
    .map((text, index) => ({ number: index + 1, text }));
}

function collectSafetySequence(root) {
  return allElements(root)
    .filter((el) => ['warning', 'caution'].includes(tagName(el)))
    .map((el) => ({ type: tagName(el), text: textOf(el) }))
    .filter((item) => item.text);
}

function collectElementCounts(root) {
  const counts = new Map();
  allElements(root).forEach((el) => counts.set(el.localName || el.nodeName, (counts.get(el.localName || el.nodeName) || 0) + 1));
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 18)
    .map(([name, count]) => ({ name, count }));
}

function collectValidation(data) {
  return [
    { ok: Boolean(data.dmCode.parts.length), label: 'DMC found', detail: 'dmCode metadata is available.' },
    { ok: Boolean(data.issue.date), label: 'Issue date found', detail: 'issueDate is available.' },
    { ok: Boolean(data.warnings.length || data.cautions.length), label: 'Safety content checked', detail: 'Warnings or cautions are present.' },
    { ok: Boolean(data.steps.length || data.descriptionBlocks.length), label: 'Usable content found', detail: 'Procedure or description content is available.' },
    { ok: Boolean(data.applicability), label: 'Applicability found', detail: 'Applicability display text is available.' },
  ];
}

function parseXml(xmlText, filename) {
  const root = new DOMParser().parseFromString(xmlText, 'application/xml');
  const parseError = root.querySelector('parsererror');
  if (parseError) throw new Error(textOf(parseError) || 'XML parse error.');

  const dmStatus = findFirst(root, ['dmStatus']);
  const security = findFirst(root, ['security']);
  const originator = findFirst(root, ['originator']);
  const responsible = findFirst(root, ['responsiblePartnerCompany']);
  const issueDate = issueDateData(root);
  const issueType = dmStatus ? dmStatus.getAttribute('issueType') || '' : '';

  const data = {
    filename,
    root: root.documentElement.localName || root.documentElement.nodeName,
    title: firstText(root, ['techName', 'title', 'infoName']) || 'No title found',
    techName: firstText(root, ['techName']),
    infoName: firstText(root, ['infoName']),
    procedureTitle: firstText(root, ['title']),
    dmCode: dmCodeData(findFirst(root, ['dmCode'])),
    issue: {
      date: issueDate,
      type: issueType,
      summary: [issueDate, issueType].filter(Boolean).join(', '),
    },
    securityClassification: security ? security.getAttribute('securityClassification') || '' : '',
    originator: originator ? originator.getAttribute('enterpriseCode') || '' : '',
    responsiblePartner: responsible ? responsible.getAttribute('enterpriseCode') || '' : '',
    applicability: firstText(root, ['displayText', 'simplePara']),
    preliminaryRequirements: collectRequirements(root, 'preliminaryRqmts'),
    closeRequirements: collectRequirements(root, 'closeRqmts'),
    warnings: collectTextBlocks(root, ['warning'], 12),
    cautions: collectTextBlocks(root, ['caution'], 12),
    steps: collectSteps(root),
    descriptionBlocks: collectTextBlocks(root, ['levelledPara'], 12),
    paragraphs: collectTextBlocks(root, ['para', 'p', 'simplePara'], 24),
    safetySequence: collectSafetySequence(root),
    topElements: collectElementCounts(root),
    rawXml: xmlText,
  };
  data.validation = collectValidation(data);
  return data;
}

function valueOrDash(value) {
  return value || 'Not found';
}

function setText(id, value) {
  document.getElementById(id).textContent = valueOrDash(value);
}

function renderEmpty(container, message = 'Nothing found in this XML.') {
  container.innerHTML = '';
  const empty = document.createElement('p');
  empty.className = 'empty';
  empty.textContent = message;
  container.appendChild(empty);
}

function renderList(containerId, items, className = 'item') {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  if (!items || items.length === 0) {
    renderEmpty(el);
    return;
  }
  items.forEach((text) => {
    const p = document.createElement('p');
    p.className = className;
    p.textContent = text;
    el.appendChild(p);
  });
}

function renderDmCode(data) {
  const el = document.getElementById('dmCode');
  el.innerHTML = '';

  if (!data.dmCode.parts || data.dmCode.parts.length === 0) {
    el.textContent = data.dmCode.details || 'No dmCode found';
    return;
  }

  const compactRow = document.createElement('div');
  compactRow.className = 'dmc-topline';

  const compact = document.createElement('div');
  compact.className = 'dmc-compact';
  compact.textContent = data.dmCode.compact || data.dmCode.parts.map((part) => part.value).join('-');

  const details = document.createElement('div');
  details.className = 'dmc-details';
  details.textContent = data.dmCode.details;

  compactRow.appendChild(compact);
  compactRow.appendChild(details);
  el.appendChild(compactRow);

  const rail = document.createElement('div');
  rail.className = 'dmc-rail';

  data.dmCode.parts.forEach((part, index) => {
    const segment = document.createElement('span');
    segment.className = `dmc-segment tone-${(index % 6) + 1}`;
    segment.title = `${part.key}: ${part.value}`;

    const label = document.createElement('span');
    label.className = 'dmc-label';
    label.textContent = part.label;

    const value = document.createElement('strong');
    value.textContent = part.value;

    segment.appendChild(label);
    segment.appendChild(value);
    rail.appendChild(segment);
  });

  el.appendChild(rail);
}

function renderSafetySequence(items) {
  const el = document.getElementById('safetySequence');
  el.innerHTML = '';
  if (!items || items.length === 0) {
    renderEmpty(el);
    return;
  }
  items.forEach((item) => {
    const box = document.createElement('div');
    box.className = `safety ${item.type}`;
    const label = document.createElement('span');
    label.className = 'safety-label';
    label.textContent = item.type;
    const text = document.createElement('p');
    text.textContent = item.text;
    box.appendChild(label);
    box.appendChild(text);
    el.appendChild(box);
  });
}

function renderSteps(steps) {
  const el = document.getElementById('steps');
  el.innerHTML = '';
  if (!steps || steps.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty-step';
    li.textContent = 'No procedural steps found.';
    el.appendChild(li);
    return;
  }
  steps.forEach((step) => {
    const li = document.createElement('li');
    li.textContent = step.text;
    el.appendChild(li);
  });
}

function renderValidation(items) {
  const el = document.getElementById('validation');
  el.innerHTML = '';
  items.forEach((item) => {
    const row = document.createElement('div');
    row.className = item.ok ? 'check ok' : 'check warn';
    const dot = document.createElement('span');
    dot.className = 'check-dot';
    const text = document.createElement('div');
    const label = document.createElement('strong');
    label.textContent = item.label;
    const detail = document.createElement('p');
    detail.textContent = item.detail;
    text.appendChild(label);
    text.appendChild(detail);
    row.appendChild(dot);
    row.appendChild(text);
    el.appendChild(row);
  });
}

function renderElements(items) {
  const elements = document.getElementById('elements');
  elements.innerHTML = '';
  items.forEach((item) => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = `${item.name}: ${item.count}`;
    elements.appendChild(chip);
  });
}

function updateRawOutput() {
  if (!currentData) return;
  if (currentRawMode === 'xml') {
    rawOutput.textContent = currentData.rawXml || '';
    return;
  }
  const jsonData = { ...currentData };
  delete jsonData.rawXml;
  rawOutput.textContent = JSON.stringify(jsonData, null, 2);
}

function render(data) {
  currentData = data;
  localStorage.setItem('s1000d:lastModule', JSON.stringify(data));

  viewer.classList.remove('hidden');
  activateTab('overviewPanel');
  document.getElementById('title').textContent = data.title;
  document.getElementById('subtitle').textContent = [data.filename, data.issue.summary].filter(Boolean).join(' | ');
  document.getElementById('rootEl').textContent = data.root;

  renderDmCode(data);
  setText('techName', data.techName);
  setText('infoName', data.infoName);
  setText('procedureTitle', data.procedureTitle);
  setText('filename', data.filename);
  setText('issueDate', data.issue.date);
  setText('issueType', data.issue.type);
  setText('security', data.securityClassification);
  setText('originator', data.originator);
  setText('responsible', data.responsiblePartner);
  renderList('applicability', data.applicability ? [data.applicability] : []);
  renderValidation(data.validation || []);
  renderSafetySequence(data.safetySequence);
  renderList('preliminaryRequirements', data.preliminaryRequirements);
  renderSteps(data.steps);
  renderList('descriptionBlocks', data.descriptionBlocks);
  renderList('closeRequirements', data.closeRequirements);
  renderElements(data.topElements);
  renderList('paragraphs', data.paragraphs);
  updateRawOutput();
}

function parseAndRender(xmlText, filename) {
  render(parseXml(xmlText, filename));
  setStatus('XML parsed successfully.', 'ok');
}

function loadDemos() {
  demoSelect.innerHTML = '';
  DEMOS.forEach((demo) => {
    const option = document.createElement('option');
    option.value = demo.id;
    option.textContent = demo.label;
    demoSelect.appendChild(option);
  });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = fileInput.files[0];
  if (!file) {
    setStatus('Choose an XML file first.', 'error');
    return;
  }

  setStatus('Parsing XML...');
  try {
    parseAndRender(await file.text(), file.name);
  } catch (error) {
    setStatus(error.message, 'error');
  }
});

demoBtn.addEventListener('click', async () => {
  const demo = DEMOS.find((item) => item.id === demoSelect.value);
  if (!demo) {
    setStatus('Choose a demo first.', 'error');
    return;
  }

  setStatus('Loading demo XML...');
  try {
    const response = await fetch(demo.path);
    if (!response.ok) throw new Error(`Could not load .`);
    parseAndRender(await response.text(), demo.filename);
  } catch (error) {
    setStatus(` If you opened this page as file://, run a small local server or use GitHub Pages so browser fetch can read examples/.`, 'error');
  }
});

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => activateTab(tab.dataset.target));
});

document.querySelectorAll('.raw-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.raw-tab').forEach((item) => item.classList.remove('active'));
    tab.classList.add('active');
    currentRawMode = tab.dataset.raw;
    updateRawOutput();
  });
});

copyDmcBtn.addEventListener('click', async () => {
  if (!currentData || !currentData.dmCode.compact) return;
  await navigator.clipboard.writeText(currentData.dmCode.compact);
  setStatus('DMC copied.', 'ok');
});

exportJsonBtn.addEventListener('click', () => {
  if (!currentData) return;
  const blob = new Blob([JSON.stringify(currentData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${currentData.filename || 's1000d-module'}.json`;
  link.click();
  URL.revokeObjectURL(url);
});

clearBtn.addEventListener('click', () => {
  viewer.classList.add('hidden');
  fileInput.value = '';
  currentData = null;
  localStorage.removeItem('s1000d:lastModule');
  setStatus('');
});

const savedModule = localStorage.getItem('s1000d:lastModule');
loadDemos();
if (savedModule) {
  try {
    render(JSON.parse(savedModule));
    setStatus('Restored last parsed module.', 'ok');
  } catch {
    localStorage.removeItem('s1000d:lastModule');
  }
}
