import { connectWorkspace, mergeSnapshots } from './sync.js';
import { url, publishableKey } from './supabase-config.js';
import { asCents, brands, channels, decimal, initialRates, MARKUP, money, packaging, productPackaging, catalogPrice, rateFor, totals } from './finance.js';

const key = 'videira-gestao-v1';
const initial = {
  products:[], clients:[], orcamentos:[], pedidos:[], rates:initialRates, das:[],
  settings:{company:'Videira Vinhoteca', bubblePrice:13000, tapeLength:50}
};
let accountKey = null;
let db = structuredClone(initial);
let savedWorkspace = structuredClone(db);
let workspace;
function loadWorkspace(storageKey) {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return structuredClone(initial);
  try { return JSON.parse(raw); }
  catch {
    alert('A cópia local está ilegível. Os dados foram preservados para recuperação.');
    throw new Error('invalid workspace');
  }
}
const app = document.querySelector('#app');
const accountPanel = document.querySelector('#account');
const doc = document.querySelector('#documento');
const names = {inicio:'Início', orcamentos:'Orçamentos', pedidos:'Pedidos', produtos:'Produtos', clientes:'Clientes', mais:'Mais', config:'Perfil'};
const methods = {credito:'Crédito', debito:'Débito', boleto:'Boleto', pix:'Pix', dinheiro:'Dinheiro'};
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[char]);
const selected = (value, current) => String(value) === String(current) ? ' selected' : '';
const options = (rows, current) => rows.map(([id, label]) =>
  `<option value="${escape(id)}"${selected(id,current)}>${escape(label)}</option>`).join('');
const input = (label, name, value = '', attrs = '') =>
  `<label>${label}<input name="${name}" value="${escape(value)}" ${attrs}></label>`;
const number = (label, name, value, attrs = '') => input(label,name,value,`type="number" min="0" step="0.01" ${attrs}`);
const select = (label, name, rows, current) =>
  `<label>${label}<select name="${name}">${options(rows,current)}</select></label>`;
const id = () => crypto.randomUUID();
const date = () => new Date().toLocaleDateString('sv-SE');
const dateLabel = value => value ? value.split('-').reverse().join('/') : '';
let page;
let filter = '';
let descending = false;
let catalogOrder = 'name';
let catalogRegion = '';
let catalogSupplier = '';
let recordWindow = 'month';
let toolsQuery = '';
const collator = new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});
const normalizeSearch = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR');
let summaryPeriod = 'today';
const icons = {
  inicio:'<path d="m3 11 9-8 9 8M5 10v11h5v-6h4v6h5V10"/>',
  orcamentos:'<path d="M7 3h8l4 4v14H5V3h2zm7 0v5h5M8 12h8m-8 4h6"/>',
  pedidos:'<path d="M4 7h16l-1 13H5L4 7zm4 1V6a4 4 0 0 1 8 0v2"/>',
  produtos:'<path d="M9 3h6m-5 0v6l-3 4v8h10v-8l-3-4V3m-7 12h10"/>',
  clientes:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  config:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
  mais:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  plus:'<path d="M12 5v14M5 12h14"/><rect x="3" y="3" width="18" height="18" rx="5"/>',
  search:'<circle cx="10" cy="10" r="5"/><path d="m14 14 5 5"/>',
  freight:'<path d="M3 5h12v12H3zm12 5h3l3 3v4h-6M5 17a2 2 0 1 0 4 0m6 0a2 2 0 1 0 4 0"/>',
  calendar:'<rect x="4" y="6" width="16" height="15" rx="3"/><path d="M8 3v6m8-6v6M4 11h16"/>',
  sort:'<path d="M8 19V5L4 9m12-4v14l4-4"/>'
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
document.querySelectorAll('aside nav a').forEach(link => {
  link.querySelector('span').innerHTML = icon(link.hash.slice(1));
});
let month = date().slice(0,7);

function save() {
  try {
    const merged = mergeSnapshots(savedWorkspace,db,loadWorkspace(accountKey),true);
    localStorage.setItem(accountKey,JSON.stringify(merged));
    savedWorkspace = structuredClone(merged);
    Object.assign(db,merged);
    workspace?.saved();
  } catch (error) {
    alert('O navegador não conseguiu gravar os dados. Verifique o espaço disponível.');
    throw error;
  }
}
function header(title, button = '') {
  return `<div class="top"><h1>${escape(title)}</h1>${button}</div>`;
}
function addButton(text) {
  return `<button class="primary" data-action="new">+ ${text}</button>`;
}
function empty(title, description) {
  return `<section class="card empty"><h2>${title}</h2><p>${description}</p></section>`;
}
function form(title, fields, action = 'Salvar') {
  app.innerHTML = header(title, '<button data-action="back">Voltar</button>') +
    `<form class="card"><div class="grid">${fields}</div><div id="details" class="details" aria-live="polite"></div>
    <div class="actions form-actions"><button class="primary" type="submit">${action}</button></div></form>`;
  return app.querySelector('form');
}
function searchField(id, label, placeholder, value = '') {
  return `<label class="search">${icon('search')}<input id="${id}" aria-label="${label}" type="search"
    placeholder="${placeholder}" value="${escape(value)}"></label>`;
}
function catalogControls() {
  const sorting = [['name','Nome (A–Z)'],['recent','Mais recentes'],['price','Menor preço de venda']];
  return `<section class="list-controls">${searchField('filter','Buscar produtos','Nome, região ou fornecedor',filter)}
    <div class="catalog-controls">${select('Ordenar','catalog-order',sorting,catalogOrder)}
    <button class="catalog-filter-toggle" type="button" data-action="catalog-filters"
      aria-controls="catalog-filter-fields" aria-expanded="${Boolean(catalogRegion || catalogSupplier)}">${icon('config')} Filtros</button>
    <div class="grid" id="catalog-filter-fields"${catalogRegion || catalogSupplier ? '' : ' hidden'}>
      <label>Região<select name="catalog-region"></select></label>
      <label>Fornecedor<select name="catalog-supplier"></select></label>
    </div></div></section><p class="results-count" id="catalog-count" aria-live="polite"></p><div id="results"></div>`;
}
function clientControls() {
  return `<div class="row filters">${searchField('filter','Buscar clientes','Buscar por nome',filter)}
    <button type="button" data-action="sort" aria-label="Inverter ordem alfabética" aria-pressed="${descending}">${icon('sort')}</button>
    </div><div id="results"></div>`;
}
function historyControls() {
  return `<nav class="history-switch" aria-label="Histórico de vendas">
    ${['pedidos','orcamentos'].map(key => `<a href="#${key}"${page === key ? ' aria-current="page"' : ''}>${icon(key)}${names[key]}</a>`).join('')}
    </nav>
    <div id="overview" aria-live="polite"></div>
    <section class="list-controls">
      ${searchField('filter','Buscar no histórico','Buscar cliente ou número',filter)}
      <div class="history-filters">
        ${select('Período','history-period',[['month','Por mês'],['recent','Últimos 7 dias'],['all','Todo o histórico']],recordWindow)}
        <label id="history-month"${recordWindow === 'month' ? '' : ' hidden'}>Mês<input id="month" type="month" value="${escape(month)}"></label>
      </div>
    </section><div id="results"></div>`;
}
function listEmpty(title, description) {
  return `<section class="card empty"><span class="empty-icon">${icon(page)}</span><h2>${title}</h2><p>${description}</p></section>`;
}
function matches(value) {
  return normalizeSearch(value).includes(normalizeSearch(filter.trim()));
}
function show() {
  const [route,section] = location.hash.slice(1).split('/');
  page = route;
  if (page === 'config' && section && settingsGroups.some(([,rows]) => rows.some(([key]) => key === section))) {
    activeSettings = section;
    history.replaceState(null,'','#config');
  }
  if (page === 'impostos') {page = 'config'; activeSettings = 'das';}
  if (!Object.hasOwn(names,page)) page = 'inicio';
  document.querySelectorAll('aside nav a').forEach(link => {
    if (link.hash === '#' + (page === 'clientes' ? 'mais' : page)) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  app.dataset.view = page;
  if (page === 'inicio') return home();
  if (page === 'config') return settings();
  if (page === 'mais') return more();
  const label = {produtos:'Adicionar produto', clientes:'Adicionar cliente', orcamentos:'Criar orçamento', pedidos:'Registrar pedido'};
  app.innerHTML = header(names[page], addButton(label[page])) +
    (page === 'produtos' ? catalogControls() : page === 'clientes' ? clientControls() : historyControls());
  drawResults();
  window.scrollTo(0,0);
  if (section === 'novo') {
    history.replaceState(null,'','#' + page);
    app.querySelector('[data-action="new"]').click();
  }
}
const homeShortcuts = [
  ['orcamentos/novo','Novo orçamento','orcamentos'],
  ['pedidos/novo','Registrar pedido','pedidos'],
  ['produtos/novo','Novo produto','plus'],
  ['clientes','Clientes','clientes'],
  ['produtos','Catálogo','produtos'],
  ['impostos','DAS do MEI','calendar']
];
function shortcutGrid(entries) {
  return `<div class="shortcut-grid">${entries.map(([route,label,symbol],index) =>
    `<a class="shortcut" href="#${route}"><span class="shortcut-symbol tint-${index % 6}">${icon(symbol)}</span><strong>${label}</strong></a>`
  ).join('')}</div>`;
}
function companyCard(heading = 'h1') {
  const company = db.settings.company || 'Videira Vinhoteca';
  const initials = company.trim().split(/\s+/).slice(0,2).map(word => word[0] ?? '').join('').toLocaleUpperCase('pt-BR');
  return `<span class="company-avatar" aria-hidden="true">${escape(initials)}</span><div><${heading}>${escape(company)}</${heading}></div>`;
}
function home() {
  const today = date();
  const period = summaryPeriod === 'today' ? today : today.slice(0,7);
  const sales = db.pedidos.filter(record => record.date.startsWith(period));
  const quotes = db.orcamentos.filter(record => record.date.startsWith(period));
  const totalFor = records => money(records.reduce((sum,record) => sum + totals(record).total,0));
  app.innerHTML = `<header class="home-head">${companyCard()}
    <a class="header-shortcut" href="#config" aria-label="Perfil">${icon('config')}</a></header>
    <section class="dashboard-summary" aria-label="Resumo financeiro">
      <div class="dashboard-bar"><h2>Resumo ${summaryPeriod === 'today' ? 'de hoje' : 'do mês'}</h2>
      <div class="summary-period" aria-label="Período do resumo">
        <button data-action="dashboard-period" data-id="today" aria-pressed="${summaryPeriod === 'today'}">Hoje</button>
        <button data-action="dashboard-period" data-id="month" aria-pressed="${summaryPeriod === 'month'}">Mês</button>
      </div></div>
      <div class="dashboard-metrics">
        <a href="#pedidos"><span>${icon('pedidos')} Vendas</span><strong>${totalFor(sales)}</strong><small>${sales.length} ${sales.length === 1 ? 'pedido' : 'pedidos'}</small></a>
        <a href="#orcamentos"><span>${icon('orcamentos')} Orçamentos</span><strong>${totalFor(quotes)}</strong><small>${quotes.length} ${quotes.length === 1 ? 'orçamento' : 'orçamentos'}</small></a>
      </div>
    </section>
    <section class="quick-panel"><div class="quick-heading"><h2>Acesso rápido</h2><a href="#mais">Ver ferramentas</a></div>${shortcutGrid(homeShortcuts)}</section>
    <section class="operational-panel"><h2>Configurações do negócio</h2><div class="settings-menu">
      <a class="tool-row" href="#config/rate"><span class="tool-icon">${icon('pedidos')}</span><span><strong>Taxas de pagamento</strong><small>Stone por modalidade</small></span><span aria-hidden="true">›</span></a>
      <a class="tool-row" href="#config/freight"><span class="tool-icon">${icon('freight')}</span><span><strong>Frete local</strong><small>Valores de entrega</small></span><span aria-hidden="true">›</span></a>
    </div></section>`;
}
const toolGroups = [
  ['Negócio',[
    ['orcamentos','Orçamentos','orcamentos'],['pedidos','Pedidos','pedidos'],
    ['produtos','Produtos','produtos'],['clientes','Clientes','clientes']
  ]],
  ['Custos e operação',[
    ['config/rate','Pagamentos','pedidos'],['config/freight','Frete local','freight'],
    ['config/pack','Embalagem','produtos'],['impostos','Impostos e DAS','calendar']
  ]],
  ['Preferências',[
    ['config/company','Dados da empresa','config'],['config/account','Minha conta','clientes']
  ]]
];
function more() {
  app.innerHTML = header('Mais') +
    `<section class="tool-search">${searchField('tools-query','Buscar ferramentas','Buscar ferramenta',toolsQuery)}</section>
      <div id="tools-results" aria-live="polite"></div>`;
  drawTools();
  window.scrollTo(0,0);
}
function drawTools() {
  const query = normalizeSearch(toolsQuery.trim());
  app.querySelector('#tools-results').innerHTML = toolGroups.map(([name,entries]) => {
    const visible = entries.filter(([,label]) => normalizeSearch(name + ' ' + label).includes(query));
    return visible.length
      ? `<section class="quick-panel tool-group"><div class="quick-heading"><h2>${name}</h2></div>${shortcutGrid(visible)}</section>`
      : '';
  }).join('') || listEmpty('Nenhuma ferramenta encontrada','Tente buscar usando outro termo.');
}
function refreshCatalogFilter(key, current, label) {
  const select = app.querySelector('[name="catalog-' + key + '"]');
  const values = [...new Set(db.products.map(product => product[key]).filter(Boolean))].sort(collator.compare);
  const choice = values.includes(current) ? current : '';
  const choices = ['',...values];
  if (choices.length !== select.options.length || choices.some((value,index) => select.options[index].value !== value)) {
    select.replaceChildren(new Option(label,''),
      ...values.map(value => new Option(value,value)));
  }
  select.value = choice;
  return choice;
}
function drawCatalog(results) {
  catalogRegion = refreshCatalogFilter('region',catalogRegion,'Todas as regiões');
  catalogSupplier = refreshCatalogFilter('supplier',catalogSupplier,'Todos os fornecedores');
  const products = db.products.filter(product =>
    matches([product.name,product.region,product.supplier].filter(Boolean).join(' ')) &&
    (!catalogRegion || product.region === catalogRegion) && (!catalogSupplier || product.supplier === catalogSupplier));
  if (catalogOrder === 'recent') products.reverse().sort((a,b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  else if (catalogOrder === 'price') products.sort((a,b) => a.price - b.price || collator.compare(a.name,b.name));
  else products.sort((a,b) => collator.compare(a.name,b.name));
  app.querySelector('#catalog-count').textContent = `${products.length} de ${db.products.length} produtos`;
  const panel = app.querySelector('.catalog-filter-toggle');
  panel.classList.toggle('has-filters',Boolean(catalogRegion || catalogSupplier));
  const rows = products.map(product => {
    const details = [product.volume && product.volume + ' mL',product.region,product.supplier].filter(Boolean).join(' · ');
    return `<button class="product-row" type="button" data-action="edit" data-id="${escape(product.id)}">
    <span class="tool-icon">${icon('produtos')}</span>
    <span class="product-row-copy"><strong>${escape(product.name)}</strong>
      ${details ? `<small>${escape(details)}</small>` : ''}<small>Custo ${money(product.cost)}</small></span>
    <span class="product-row-price"><strong>${money(product.price)}</strong><small>Venda</small></span>
    <span class="list-chevron" aria-hidden="true">›</span></button>`;
  }).join('');
  results.innerHTML = rows ? `<div class="record-list">${rows}</div>` : listEmpty(
    db.products.length ? 'Nenhum produto encontrado' : 'Ainda sem produtos',
    db.products.length ? 'Altere a busca ou os filtros.' : 'Adicione um produto para começar o catálogo.');
}
function drawClients(results) {
  const clients = db.clients.filter(entry => matches(entry.name))
    .sort((a,b) => (descending ? -1 : 1) * collator.compare(a.name,b.name));
  results.innerHTML = clients.map(entry => `<section class="card catalog-entry">
    <span class="tool-icon">${icon('clientes')}</span><div><h2>${escape(entry.name)}</h2>
    <small>${escape(entry.phone || entry.email)}</small></div>
    <div class="catalog-end"><button data-action="edit" data-id="${escape(entry.id)}">Editar</button></div></section>`).join('') ||
    listEmpty(filter ? 'Nenhum resultado' : 'Ainda sem clientes',
      filter ? 'Tente buscar por outro nome.' : 'Adicione um cliente para usar nos orçamentos e pedidos.');
}
function drawHistory(results) {
  const lastWeek = new Date();
  lastWeek.setDate(lastWeek.getDate() - 6);
  const start = lastWeek.toLocaleDateString('sv-SE');
  const end = date();
  const records = db[page].filter(record =>
    (recordWindow === 'recent' ? record.date >= start && record.date <= end :
      recordWindow === 'all' || !month || record.date.startsWith(month)) &&
    matches(record.client.name + ' ' + record.number)).sort((a,b) => b.date.localeCompare(a.date));
  const sum = records.reduce((total,record) => total + totals(record).total,0);
  app.querySelector('#overview').innerHTML = `<section class="history-stats">
    <div><small>${page === 'orcamentos' ? 'Total orçado' : 'Total em pedidos'}</small><strong>${money(sum)}</strong></div>
    <div><small>Registros</small><strong>${records.length}</strong></div></section>`;
  const days = new Map();
  for (const record of records) {
    if (!days.has(record.date)) days.set(record.date,[]);
    days.get(record.date).push(record);
  }
  results.innerHTML = Array.from(days,([day,entries]) => `<section class="history-day"><h2>${dateLabel(day)}</h2>
    <div class="record-list">${entries.map(record => `<button class="product-row" type="button" data-action="view"
      data-id="${escape(record.id)}"><span class="tool-icon">${icon(page)}</span>
      <span class="product-row-copy"><strong>${escape(record.client.name)}</strong><small>${escape(record.number)}</small></span>
      <span class="product-row-price"><strong>${money(totals(record).total)}</strong></span>
      <span class="list-chevron" aria-hidden="true">›</span></button>`).join('')}</div></section>`).join('') ||
    listEmpty('Nenhum registro neste período','Experimente outro período ou limpe a busca.');
}
function drawResults() {
  const results = app.querySelector('#results');
  if (page === 'produtos') drawCatalog(results);
  else if (page === 'clientes') drawClients(results);
  else drawHistory(results);
}
function payment(values = {}) {
  return select('Canal', 'channel', Object.entries(channels), values.channel ?? 'link') +
    select('Forma de pagamento','method',Object.entries(methods), values.method ?? 'credito') +
    select('Bandeira','brand',brands.map(brand => [brand,brand]),values.brand) +
    input('Parcelas','installments',values.installments ?? 1,'type="number" min="1" max="24" step="1" required');
}
function values(formElement) {
  return Object.fromEntries(new FormData(formElement));
}
function client(entry = {}) {
  const fields = input('Nome ou razão social','name',entry.name,'required maxlength="150"') +
    input('CPF ou CNPJ','taxId',entry.taxId) + input('Telefone','phone',entry.phone,'type="tel"') +
    input('E-mail','email',entry.email,'type="email"') + input('Endereço','address',entry.address);
  form(entry.id ? 'Editar cliente' : 'Novo cliente', fields).onsubmit = event => {
    event.preventDefault();
    const data = values(event.currentTarget);
    if (!data.name.trim()) return alert('Informe o nome do cliente.');
    Object.assign(entry, data, {name:data.name.trim()});
    if (!entry.id) db.clients.push(Object.assign(entry,{id:id()}));
    else db.clients = db.clients.map(current => current.id === entry.id ? entry : current);
    save();
    show();
  };
}
function product(entry = {}) {
  const hasDetails = ['tax','packaging','volume','region','supplier'].some(key => entry[key] != null && entry[key] !== '');
  const fields = '<div class="wide product-name">' +
    input('Nome do produto','name',entry.name,'required maxlength="150"') + '</div>' +
    number('Preço de custo (R$)','cost',decimal(entry.cost),'required inputmode="decimal"') +
    number('Preço de venda (R$)','price',decimal(entry.price),'required inputmode="decimal"') +
    `<div id="pricing" class="wide pricing" aria-live="polite"></div>
    <details class="wide product-details"${hasDetails ? ' open' : ''}><summary>Detalhes do produto</summary><div class="grid">
    ${number('Imposto por unidade (R$)','tax',decimal(entry.tax),'inputmode="decimal"')}
    ${number('Embalagem por unidade (R$)','packaging',decimal(entry.packaging),'inputmode="decimal"')}
    ${input('Volume (mL)','volume',entry.volume,'type="number" min="1" step="1" inputmode="numeric"')}
    ${input('Região','region',entry.region,'maxlength="100"')}
    ${input('Fornecedor','supplier',entry.supplier,'maxlength="150"')}</div></details>`;
  const editor = form(entry.id ? 'Editar produto' : 'Novo produto', fields, 'Salvar produto');
  const pricing = editor.querySelector('#pricing');
  editor.classList.add('product-editor');
  function optionalMoney(value) { return value === '' ? null : asCents(value); }
  function recommendation() {
    const data = values(editor);
    const pack = productPackaging({packaging:optionalMoney(data.packaging)},db.settings);
    const minimum = data.cost === '' ? null :
      catalogPrice(asCents(data.cost) + (optionalMoney(data.tax) ?? db.settings.defaultTax ?? 0) + (pack ?? 0),db.rates);
    pricing.innerHTML = `<div><span>Preço mínimo sugerido</span><strong>${minimum == null ? '—' : money(minimum)}</strong></div>
      ${minimum == null ? '' : '<button type="button" id="use-price">Aplicar preço</button>'}
      <small>Markup de ${MARKUP}% com a maior cobrança de pagamento cadastrada.
      ${pack == null ? 'Embalagem ainda sem valor.' : `Embalagem considerada: ${money(pack)}.`}
      ${db.settings.defaultTax != null && data.tax === '' ? `Imposto padrão: ${money(db.settings.defaultTax)}.` : ''}</small>`;
    pricing.querySelector('#use-price')?.addEventListener('click',() => {
      editor.elements.price.value = decimal(minimum);
      editor.elements.price.focus();
    });
    return minimum;
  }
  editor.addEventListener('input',event => {
    if (['cost','tax','packaging'].includes(event.target.name)) recommendation();
  });
  recommendation();
  editor.onsubmit = event => {
    event.preventDefault();
    const data = values(editor);
    const minimum = recommendation();
    if (!data.name.trim()) return alert('Informe o nome do produto.');
    if (minimum == null || asCents(data.price) < minimum) return alert('Use um preço que cubra o markup mínimo de 25%.');
    const product = {...entry,name:data.name.trim(),cost:asCents(data.cost),price:asCents(data.price),
      tax:optionalMoney(data.tax),packaging:optionalMoney(data.packaging),volume:data.volume ? Number(data.volume) : null,
      region:data.region.trim(),supplier:data.supplier.trim()};
    delete product.reference;
    if (entry.id) db.products = db.products.map(current => current.id === entry.id ? product : current);
    else db.products.push({...product,id:id(),createdAt:new Date().toISOString()});
    save();
    show();
  };
}
function transaction() {
  if (!db.clients.length || !db.products.length) {
    const shortcuts = [
      ['clientes','Cadastrar cliente',db.clients.length],
      ['produtos','Cadastrar produto',db.products.length]
    ];
    app.innerHTML = header(page === 'orcamentos' ? 'Novo orçamento' : 'Novo pedido', '<button data-action="back">Voltar</button>') +
      `<section class="card prerequisites"><h2>Antes de começar</h2><p>Você precisa de um cliente e um produto para continuar.</p>
      ${shortcuts.filter(([, ,count]) => !count).map(([key,label]) =>
        `<a href="#${key}"><span class="tool-icon">${icon(key)}</span><strong>${label}</strong><span aria-hidden="true">›</span></a>`
      ).join('')}</section>`;
    return;
  }
  const quote = page === 'orcamentos';
  const clientOptions = db.clients.map(entry => [entry.id,entry.name]);
  const fields = select('Cliente','clientId',clientOptions) + input('Data','date',date(),'type="date" required') +
    (quote ? input('Válido até','validUntil','','type="date"') : '') +
    '<section class="wide"><h2 class="form-title">Produtos</h2><div id="items"></div><button type="button" id="add-item">+ Produto</button></section>' +
    number('Desconto em R$','discount','0.00') + input('Transportadora ou serviço','carrier','', 'placeholder="Frenet, Correios…"') +
    number('Custo do frete em R$','shippingCost','0.00') + number('Frete cobrado em R$','shipping','0.00') +
    (db.settings.localFreight ? '<div class="wide"><button type="button" id="apply-freight">Aplicar frete local</button></div>' : '') +
    payment() + input('Link Stone (opcional)','paymentLink','','type="url"') +
    '<label class="wide">Observações<textarea name="notes"></textarea></label>';
  const editor = form(quote ? 'Novo orçamento' : 'Registrar pedido', fields,quote ? 'Salvar orçamento' : 'Salvar pedido');
  const list = editor.querySelector('#items');
  function line() {
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = select('Produto','product',db.products.map(entry => [entry.id,`${entry.name} · ${money(entry.price)}`])) +
      input('Qtd.','quantity',1,'type="number" min="1" max="10000" step="1" required') +
      '<button type="button" aria-label="Remover produto">×</button>';
    row.querySelector('button').onclick = () => { if (list.children.length > 1) row.remove(); refresh(); };
    list.append(row);
  }
  function collect() {
    const data = values(editor);
    const items = [...list.children].map(row => {
      const item = db.products.find(entry => entry.id === row.querySelector('select').value);
      return {name:item.name,description:item.description,cost:item.cost,price:item.price,
        packaging:productPackaging(item,db.settings) ?? 0,tax:item.tax ?? db.settings.defaultTax ?? 0,quantity:Number(row.querySelector('input').value)};
    });
    const { logo, company, companyTaxId, companyAddress, companyContact, companyEmail } = db.settings;
    return {...data, items, client:{...db.clients.find(entry => entry.id === data.clientId)},
      company:{ logo, company, companyTaxId, companyAddress, companyContact, companyEmail },
      discount:asCents(data.discount),shipping:asCents(data.shipping),shippingCost:asCents(data.shippingCost),
      rate:rateFor(db.rates,data) ?? null};
  }
  function refresh() {
    const record = collect();
    const total = totals(record);
    editor.querySelector('#details').innerHTML = `<p>Total do cliente <strong>${money(total.total)}</strong></p>` +
      (record.rate ? `<p>Taxa de pagamento ${money(total.fee)} · Líquido ${money(total.net)}</p>` :
        '<p class="notice">Taxa a configurar para esta modalidade.</p>') +
      (total.result == null ? '' : `<p>Resultado estimado ${money(total.result)}${total.markup == null ? '' : ` · Markup ${total.markup.toFixed(2).replace('.',',')}%`}</p>`) +
      (total.markup != null && total.markup < MARKUP ? '<p class="notice">Markup abaixo de 25%.</p>' : '');
  }
  editor.querySelector('#apply-freight')?.addEventListener('click',() => {
    const {label,cost,price} = db.settings.localFreight;
    editor.elements.carrier.value = label;
    editor.elements.shippingCost.value = decimal(cost);
    editor.elements.shipping.value = decimal(price);
    refresh();
  });
  editor.querySelector('#add-item').onclick = () => {line(); refresh();};
  editor.addEventListener('input',refresh);
  line();
  refresh();
  editor.onsubmit = event => {
    event.preventDefault();
    const record = collect();
    if (record.discount > totals(record).subtotal) return alert('O desconto excede o subtotal dos produtos.');
    if (record.validUntil && record.validUntil < record.date) return alert('A validade precisa ser igual ou posterior à data.');
    if (totals(record).markup < MARKUP && totals(record).markup != null) {
      if (quote) return alert('Ajuste o orçamento para atingir o markup mínimo de 25%.');
      if (!confirm('O markup ficou abaixo de 25%. Registrar esta venda mesmo assim?')) return;
    }
    record.id = id();
    record.number = `${quote ? 'ORC' : 'PED'}-${record.id.slice(0,8).toUpperCase()}`;
    db[page].unshift(record);
    save();
    recordWindow = 'month';
  month = record.date.slice(0,7);
    filter = '';
    show();
  };
}
const settingsGroups = [
  ['Empresa',[
    ['company','Dados da empresa','Cadastro e logo do orçamento','produtos']
  ]],
  ['Custos e operação',[
    ['rate','Pagamentos','Taxas da Stone por modalidade','pedidos'],
    ['freight','Frete local','Valores padrão para entregas locais','freight'],
    ['pack','Embalagem','Custo por unidade e materiais','produtos'],
    ['das','Impostos','DAS por competência e imposto por unidade','orcamentos']
  ]],
  ['Acesso',[
    ['account','Conta','Sincronização, cópia e sessão','clientes']
  ]]
];
let activeSettings = '';
function settings() {
  const settings = db.settings;
  const section = settingsGroups.flatMap(([,rows]) => rows).find(([key]) => key === activeSettings);
  app.innerHTML = header(section?.[1] ?? 'Perfil', section ? '<button data-action="settings-back">Voltar</button>' : '');
  window.scrollTo(0,0);
  if (!section) {
    app.insertAdjacentHTML('beforeend', `<section class="card profile-company">${companyCard('h2')}
      <a href="#config/account" class="header-shortcut" aria-label="Configurações da conta">${icon('clientes')}</a></section>`);
    app.insertAdjacentHTML('beforeend', settingsGroups.map(([label,rows]) =>
      `<section class="settings-group"><h2>${label}</h2><div class="card settings-menu">${rows.map(([key,title,description,symbol]) =>
        `<button class="tool-row" data-action="settings-open" data-id="${key}"><span class="tool-icon">${icon(symbol)}</span><span><strong>${title}</strong><small>${description}</small></span><span aria-hidden="true">›</span></button>`
      ).join('')}</div></section>`
    ).join(''));
    return;
  }
  if (activeSettings === 'account') {
    app.append(accountPanel);
    accountPanel.hidden = false;
    accountPanel.open = true;
    return;
  }
  const freight = settings.localFreight ?? {};
  app.insertAdjacentHTML('beforeend',`<form id="company" class="card"><div class="grid">
    ${input('Empresa','company',settings.company,'required')}
    ${input('CNPJ','companyTaxId',settings.companyTaxId)}
    ${input('Endereço','companyAddress',settings.companyAddress)}
    ${input('Telefone ou contato','companyContact',settings.companyContact)}
    ${input('E-mail da empresa','companyEmail',settings.companyEmail,'type="email"')}
    ${input('Logo do orçamento','logo','','type="file" accept="image/png,image/jpeg,image/webp"')}
    </div><div class="form-actions"><button class="primary">Salvar dados</button></div></form>
    <form id="pack" class="card"><div class="grid">
    ${number('Plástico-bolha · preço do rolo (R$)','bubblePrice',decimal(settings.bubblePrice),'required')}
    ${number('Largura do rolo (m)','bubbleWidth',settings.bubbleWidth)}
    ${number('Comprimento do rolo (m)','bubbleLength',settings.bubbleLength)}
    ${number('Largura do corte por garrafa (m)','cutWidth',settings.cutWidth)}
    ${number('Comprimento do corte por garrafa (m)','cutLength',settings.cutLength)}
    ${number('Fita · preço por rolo (R$)','tapePrice',decimal(settings.tapePrice))}
    ${number('Fita por rolo (m)','tapeLength',settings.tapeLength)}
    ${number('Fita usada por garrafa (m)','tapeUse',settings.tapeUse)}
    </div><p class="stats">Caixa ${money(0)} · ${packaging(settings) == null ? 'Embalagem a configurar' : 'Embalagem por unidade ' + money(packaging(settings))}</p>
    <button class="primary">Salvar embalagem</button></form>
    <form id="freight" class="card"><div class="grid">
    ${input('Nome do serviço','label',freight.label ?? 'Entrega local','required maxlength="100"')}
    ${number('Custo por entrega (R$)','cost',decimal(freight.cost),'required')}
    ${number('Valor cobrado do cliente (R$)','price',decimal(freight.price),'required')}
    </div><p class="stats">Você pode aplicar estes valores nos pedidos e orçamentos.</p>
    <button class="primary">Salvar frete local</button></form>
    <form id="rate" class="card"><div class="grid">
    ${payment()}${number('Percentual (%)','percent','','max="99.99"')}${number('Taxa fixa (R$)','fixed','')}
    </div><p class="stats">Stone no site em 15 dias. Link no dia seguinte, conforme as capturas.</p>
    <button class="primary">Salvar taxa</button></form>
    <details id="rate-list" class="card"><summary>Taxas cadastradas</summary><div class="details">${db.rates.map(rate =>
      `<small>${escape(channels[rate.channel])} · ${escape(rate.brand)} ${escape(methods[rate.method])} ${rate.installments}x · ${rate.percent ?? 0}% + ${money(rate.fixed ?? 0)}</small>`
    ).join('')}</div></details>
    <form id="unit-tax" class="card"><h2 class="form-title">Custo por unidade</h2><div class="grid">
    ${number('Imposto padrão por unidade (R$)','tax',decimal(settings.defaultTax))}
    </div><p class="stats">Valor opcional para a formação de preço. A guia do MEI é mensal.</p>
    <button class="primary">Salvar imposto padrão</button></form>
    <form id="das" class="card"><h2 class="form-title">DAS do MEI</h2><div class="grid">
    ${input('Competência','period',date().slice(0,7),'type="month" required')}
    ${number('Valor da guia (R$)','amount','','required')}
    </div><p class="stats">${db.das.length ? db.das.map(entry => `${escape(entry.period)} · ${money(entry.amount)}`).join(' / ') : 'Informe o valor da sua guia.'}</p>
    <button class="primary">Salvar DAS</button></form>`);
  const extra = {rate:'rate-list',das:'unit-tax'};
  for (const element of app.children) {
    if (element.id) element.hidden = element.id !== activeSettings && element.id !== extra[activeSettings];
  }
  app.querySelector('#company').onsubmit = async event => {
    event.preventDefault();
    const data = values(event.currentTarget);
    const file = data.logo;
    let logo = settings.logo;
    if (file.size) {
      if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 400000) {
        return alert('Escolha uma imagem PNG, JPEG ou WebP de até 400 KB.');
      }
      logo = await new Promise((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }
    const {company,companyTaxId,companyAddress,companyContact,companyEmail} = data;
    Object.assign(db.settings,{company,companyTaxId,companyAddress,companyContact,companyEmail,logo});
    save();
    show();
  };
  app.querySelector('#pack').onsubmit = event => {
    event.preventDefault();
    const data = values(event.currentTarget);
    const settings = db.settings;
    ['bubbleWidth','bubbleLength','cutWidth','cutLength','tapeLength','tapeUse'].forEach(name => {
      settings[name] = Number(data[name]) || null;
    });
    settings.bubblePrice = asCents(data.bubblePrice);
    settings.tapePrice = data.tapePrice === '' ? null : asCents(data.tapePrice);
    save();
    show();
  };
  app.querySelector('#freight').onsubmit = event => {
    event.preventDefault();
    const {label,cost,price} = values(event.currentTarget);
    if (!label.trim()) return alert('Informe o nome do serviço.');
    db.settings.localFreight = {label:label.trim(),cost:asCents(cost),price:asCents(price)};
    save();
    show();
  };
  app.querySelector('#unit-tax').onsubmit = event => {
    event.preventDefault();
    const {tax} = values(event.currentTarget);
    db.settings.defaultTax = tax === '' ? null : asCents(tax);
    save();
    show();
  };
  app.querySelector('#rate').onsubmit = event => {
    event.preventDefault();
    const data = values(event.currentTarget);
    if (data.method === 'dinheiro') return alert('Pagamento em dinheiro já é tratado sem taxa.');
    if (data.percent === '' && data.fixed === '') return alert('Informe uma taxa percentual ou fixa.');
    const index = db.rates.indexOf(rateFor(db.rates,data));
    const card = data.method === 'credito' || data.method === 'debito';
    const rate = {channel:data.channel,method:data.method,brand:card ? data.brand : '',
      installments:data.method === 'credito' ? Number(data.installments) : 1,
      percent:Number(data.percent),fixed:asCents(data.fixed)};
    if (index < 0) db.rates.push(rate);
    else db.rates[index] = rate;
    save();
    show();
  };
  app.querySelector('#das').onsubmit = event => {
    event.preventDefault();
    const {period,amount} = values(event.currentTarget);
    db.das = db.das.filter(entry => entry.period !== period);
    db.das.unshift({period,amount:asCents(amount)});
    save();
    show();
  };
}
const documentLines = content => content.filter(Boolean).map(value => `<p>${escape(value)}</p>`).join('');
function quoteDocument(record) {
  const {company,client:person} = record;
  const total = totals(record);
  const hasLogo = company.logo && /^data:image\/(png|jpeg|webp);base64,/.test(company.logo);
  const logo = hasLogo ? company.logo : '/videira-logo.svg';
  const payment = methods[record.method] ?
    methods[record.method] + (record.method === 'credito' ? ` em ${record.installments}x` : '') : '';
  const details = documentLines([payment,record.carrier,record.paymentLink,record.notes]);
  return `<article class="doc quote-doc">
    <header class="quote-header">
      <div class="quote-brand"><img class="${hasLogo ? '' : 'quote-logo-default'}" src="${escape(logo)}" alt="Logo da Videira Vinhoteca">
        <div><h2>${escape(company.company)}</h2>
        ${documentLines([company.companyTaxId,company.companyAddress,company.companyContact,company.companyEmail])}</div>
      </div>
      <div class="quote-meta"><h1>Orçamento</h1><strong>${escape(record.number)}</strong>
        <p>Emissão <b>${dateLabel(record.date)}</b></p>
        ${record.validUntil ? `<p>Validade <b>${dateLabel(record.validUntil)}</b></p>` : ''}
      </div>
    </header>
    <section class="quote-customer"><span>Cliente</span><h2>${escape(person.name)}</h2>
      ${documentLines([person.taxId,person.address,person.phone,person.email])}</section>
    <table class="quote-items">
      <thead><tr><th scope="col">Nº</th><th scope="col">Produto</th><th scope="col">Unitário</th>
      <th scope="col">Qtd.</th><th scope="col">Total</th></tr></thead>
      <tbody>${record.items.map((item,index) => `<tr><td>${index + 1}</td>
        <td><strong>${escape(item.name)}</strong>${item.description ? `<small>${escape(item.description)}</small>` : ''}</td>
        <td>${money(item.price)}</td><td>${item.quantity}</td><td><strong>${money(item.price * item.quantity)}</strong></td>
      </tr>`).join('')}</tbody>
    </table>
    <section class="quote-bottom">
      ${details ? `<div class="quote-details"><h2>Condições</h2>${details}</div>` : ''}
      <dl class="quote-totals">
        <div><dt>Subtotal</dt><dd>${money(total.subtotal)}</dd></div>
        ${record.discount ? `<div><dt>Desconto</dt><dd>−${money(record.discount)}</dd></div>` : ''}
        ${record.shipping ? `<div><dt>Frete</dt><dd>${money(record.shipping)}</dd></div>` : ''}
        <div class="quote-total"><dt>Total</dt><dd>${money(total.total)}</dd></div>
      </dl>
    </section>
    <footer><strong>Agradecemos pela preferência!</strong><a href="https://videiravinhoteca.shop">videiravinhoteca.shop</a></footer>
  </article>`;
}
function view(record) {
  const quote = page === 'orcamentos';
  const total = totals(record);
  const info = record.company;
  const person = record.client;
  const lines = documentLines;
  doc.innerHTML = `<div class="preview-bar"><button data-action="close">Voltar</button>
    ${quote ? '<button class="primary" data-action="print">Imprimir / salvar PDF</button>' : ''}</div>
    ${quote ? quoteDocument(record) : `<article class="doc"><header><div><h2>${escape(info.company)}</h2></div>
    <div><h1>Pedido</h1><p>${escape(record.number)} · ${dateLabel(record.date)}</p>
    ${record.validUntil ? `<p>Validade ${dateLabel(record.validUntil)}</p>` : ''}</div></header>
    <section class="parties grid"><div><h2>Empresa</h2>${lines([info.company,info.companyTaxId,info.companyAddress,info.companyContact])}</div>
    <div><h2>Cliente</h2>${lines([person.name,person.taxId,person.address,person.phone,person.email])}</div></section>
    <table><thead><tr><th scope="col">Produto</th><th scope="col">Qtd.</th><th scope="col">Unitário</th><th scope="col">Total</th></tr></thead><tbody>
    ${record.items.map(item => `<tr><td>${escape(item.name)}<br><small>${escape(item.description)}</small></td><td>${item.quantity}</td>
      <td>${money(item.price)}</td><td>${money(item.price * item.quantity)}</td></tr>`).join('')}</tbody></table>
    <div class="totals"><p>Subtotal ${money(total.subtotal)}</p>
    ${record.discount ? `<p>Desconto −${money(record.discount)}</p>` : ''}
    ${record.shipping ? `<p>Frete ${money(record.shipping)}</p>` : ''}
    <p><strong>Total ${money(total.total)}</strong></p></div>
    ${lines([methods[record.method] + (record.method === 'credito' ? ` em ${record.installments}x` : ''), record.carrier,record.paymentLink,record.notes])}
    <section class="card">${lines([total.fee == null ? 'Taxa a configurar' : 'Taxa de pagamento ' + money(total.fee),
      total.result != null ? 'Resultado estimado ' + money(total.result) : '',
      total.markup != null ? 'Markup ' + total.markup.toFixed(2).replace('.',',') + '%' : ''])}</section>
    <footer><a href="https://videiravinhoteca.shop">videiravinhoteca.shop</a></footer></article>`}`;
  doc.hidden = false;
  document.body.classList.add('preview');
  window.scrollTo(0,0);
}
function close() {
  doc.hidden = true;
  document.body.classList.remove('preview');
}
document.addEventListener('click',event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const {action,id} = control.dataset;
  if (action === 'print') return window.print();
  if (action === 'close') return close();
  if (action === 'back') return show();
  if (action === 'settings-open' || action === 'settings-back') {
    activeSettings = action === 'settings-open' ? id : '';
    return settings();
  }
  if (action === 'dashboard-period') {
    summaryPeriod = id;
    home();
    app.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    return;
  }
  if (action === 'catalog-filters') {
    const fields = app.querySelector('#catalog-filter-fields');
    fields.hidden = !fields.hidden;
    control.setAttribute('aria-expanded',String(!fields.hidden));
    return;
  }
  if (action === 'sort') {
    descending = !descending;
    control.setAttribute('aria-pressed',String(descending));
    return drawResults();
  }
  if (action === 'view') return view(db[page].find(record => record.id === id));
  if (page === 'produtos') return product(db.products.find(entry => entry.id === id));
  if (page === 'clientes') return client(db.clients.find(entry => entry.id === id));
  transaction();
});
app.addEventListener('input',event => {
  if (event.target.id === 'filter') { filter = event.target.value; drawResults(); }
  if (event.target.id === 'tools-query') { toolsQuery = event.target.value; drawTools(); }
  if (event.target.id === 'month') { month = event.target.value; drawResults(); }
});
app.addEventListener('change',event => {
  const {name,value} = event.target;
  if (name === 'catalog-order') catalogOrder = value;
  else if (name === 'catalog-region') catalogRegion = value;
  else if (name === 'catalog-supplier') catalogSupplier = value;
  else if (name === 'history-period') {
    recordWindow = value;
    app.querySelector('#history-month').hidden = value !== 'month';
  } else return;
  drawResults();
});
window.addEventListener('hashchange',() => {
  if (accountKey) { filter = ''; toolsQuery = ''; activeSettings = ''; close(); show(); }
});

async function startSync() {
  const shell = document.querySelector('.shell');
  const access = document.querySelector('#access');
  const card = access.querySelector('.access-card');
  const message = document.querySelector('#access-message');
  const state = accountPanel.querySelector('#sync-state');
  const resolve = accountPanel.querySelector('#keep-local');
  const privateRoute = location.pathname.replace(/\/$/,'') === '/acesso';
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const canSignIn = privateRoute || installed;
  const status = (label, conflict = false) => {
    state.textContent = label;
    resolve.hidden = !conflict;
    if (label !== 'Sincronizando…' && label !== 'Sincronizado') {
      accountPanel.open = true;
    }
  };
  function lock(label) {
    workspace?.setOwner(null);
    accountKey = null;
    db = structuredClone(initial);
    savedWorkspace = structuredClone(db);
    app.replaceChildren();
    doc.replaceChildren();
    close();
    shell.hidden = true;
    access.hidden = false;
    message.textContent = label;
  }

  try {
    const {createClient} = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm');
    const client = createClient(url,publishableKey,{auth:{detectSessionInUrl:false}});
    workspace = connectWorkspace({
      client,initial,status,
      read:() => loadWorkspace(accountKey),
      replace(snapshot) {
        localStorage.setItem(accountKey,JSON.stringify(snapshot));
        Object.assign(db,snapshot);
        savedWorkspace = structuredClone(snapshot);
        if (app.querySelector('#results')) drawResults();
        else if (page === 'inicio') home();
      }
    });
    if (canSignIn) {
      const passwordForm = document.createElement('form');
      passwordForm.innerHTML = '<label>E-mail<input name="email" type="email" autocomplete="username" required></label>' +
        '<label>Senha<input name="password" type="password" autocomplete="current-password" required></label>' +
        '<button class="primary">Entrar</button>';
      passwordForm.onsubmit = async event => {
        event.preventDefault();
        const {email,password} = values(passwordForm);
        const button = passwordForm.querySelector('button');
        button.disabled = true;
        try {
          const {error} = await client.auth.signInWithPassword({email:email.trim(),password});
          if (error) message.textContent = error.status === 429
            ? 'Houve muitas tentativas. Aguarde antes de tentar de novo.'
            : 'Não foi possível entrar. Confira o e-mail e a senha.';
          else passwordForm.reset();
        } catch {
          message.textContent = 'Não foi possível conectar. Tente novamente.';
        } finally {
          button.disabled = false;
        }
      };
      card.append(passwordForm);
    }
    let accessCheck = 0;
    async function checkAccess(session) {
      const check = ++accessCheck;
      if (!session) return lock(canSignIn ? 'Entre com seu e-mail e senha.' : 'Acesso restrito.');
      try {
        const user = session.user.id;
        const {data,error} = await client.from('invoice_owner').select('user_id,password_ready').eq('user_id',user).maybeSingle();
        if (accessCheck !== check) return;
        if (error || !data?.password_ready) return lock(error ? 'Não foi possível confirmar o acesso.' : 'Esta conta não tem acesso ao painel.');
        const nextKey = key + ':' + user;
        if (accountKey === nextKey) return;
        if (localStorage.getItem(nextKey) == null && !localStorage.getItem(key + ':imported')) {
          const legacy = localStorage.getItem(key);
          if (legacy) {
            localStorage.setItem(nextKey,legacy);
            localStorage.setItem(key + ':imported',user);
          }
        }
        db = loadWorkspace(nextKey);
        savedWorkspace = structuredClone(db);
        accountKey = nextKey;
        show();
        access.hidden = true;
        shell.hidden = false;
        workspace.setOwner(user);
      } catch {
        if (accessCheck === check) lock('Não foi possível abrir o painel.');
      }
    }
    const changePassword = accountPanel.querySelector('#change-password');
    const passwordStatus = changePassword.querySelector('[role="status"]');
    changePassword.onsubmit = async event => {
      event.preventDefault();
      const {password,confirmation} = values(changePassword);
      if (password !== confirmation) {
        passwordStatus.textContent = 'As senhas precisam ser iguais.';
        return;
      }
      const button = changePassword.querySelector('button');
      button.disabled = true;
      try {
        const {error} = await client.auth.updateUser({password});
        if (!error) {
          changePassword.reset();
          passwordStatus.textContent = 'Senha alterada.';
        } else if (error.code === 'reauthentication_needed') {
          passwordStatus.textContent = 'Saia, entre novamente com sua senha atual e tente outra vez.';
        } else if (error.code === 'same_password') {
          passwordStatus.textContent = 'Escolha uma senha diferente da atual.';
        } else {
          passwordStatus.textContent = 'Não foi possível alterar a senha. Confira os requisitos e tente outra vez.';
        }
      } catch {
        passwordStatus.textContent = 'Não foi possível conectar. Tente novamente.';
      } finally {
        button.disabled = false;
      }
    };
    client.auth.onAuthStateChange((_event,session) => setTimeout(() => checkAccess(session),0));
    accountPanel.querySelector('#logout').onclick = async () => {
      const {error} = await client.auth.signOut({scope:'local'});
      if (error) status('Não foi possível encerrar a sessão. Tente novamente.');
    };
    resolve.onclick = () => {
      if (confirm('Usar a versão salva neste dispositivo para o registro em conflito?')) void workspace.sync(true);
    };
  } catch {
    lock('Não foi possível verificar o acesso. Tente novamente.');
  }
}

accountPanel.querySelector('#backup').onclick = () => {
  const file = new Blob([JSON.stringify(loadWorkspace(accountKey),null,2)],{type:'application/json'});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'invoice-backup-' + date() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),1000);
};
void startSync();
