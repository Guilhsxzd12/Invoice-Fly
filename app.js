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
const names = {inicio:'Início', orcamentos:'Orçamentos', pedidos:'Pedidos', produtos:'Produtos', clientes:'Clientes', config:'Configurações'};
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
const icons = {
  inicio:'<path d="m3 11 9-8 9 8M5 10v11h5v-6h4v6h5V10"/>',
  orcamentos:'<path d="M7 3h8l4 4v14H5V3h2zm7 0v5h5M8 12h8m-8 4h6"/>',
  pedidos:'<path d="M4 7h16l-1 13H5L4 7zm4 1V6a4 4 0 0 1 8 0v2"/>',
  produtos:'<path d="M9 3h6m-5 0v6l-3 4v8h10v-8l-3-4V3m-7 12h10"/>',
  clientes:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  config:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
  search:'<circle cx="10" cy="10" r="5"/><path d="m14 14 5 5"/>',
  freight:'<path d="M3 5h12v12H3zm12 5h3l3 3v4h-6M5 17a2 2 0 1 0 4 0m6 0a2 2 0 1 0 4 0"/>',
  calendar:'<rect x="4" y="6" width="16" height="15" rx="3"/><path d="M8 3v6m8-6v6M4 11h16"/>',
  sort:'<path d="M8 19V5L4 9m12-4v14l4-4"/>'
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
document.querySelectorAll('nav a').forEach(link => {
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
function searchBar(dates = false) {
  return `${dates ? `<div class="period"><label>${icon('calendar')}<input id="month" aria-label="Mês" type="month" value="${escape(month)}"></label>
    <button data-action="all-periods" aria-pressed="${!month}">Todos</button></div><div id="overview"></div>` : ''}
    <div class="row filters"><label class="search">${icon('search')}<input id="filter" aria-label="Buscar" type="search" placeholder="${dates ? 'Buscar cliente ou número' : 'Buscar por nome'}" value="${escape(filter)}"></label>
    ${dates ? '' : `<button type="button" data-action="sort" aria-label="Inverter ordem alfabética" aria-pressed="${descending}">${icon('sort')}</button>`}</div><div id="results"></div>`;
}
function listEmpty(title, description) {
  return `<section class="card empty"><span class="empty-icon">${icon(page)}</span><h2>${title}</h2><p>${description}</p></section>`;
}
function matches(value) {
  return value.toLocaleLowerCase('pt-BR').includes(filter.trim().toLocaleLowerCase('pt-BR'));
}
function show() {
  page = location.hash.slice(1);
  if (page === 'impostos') {page = 'config'; activeSettings = 'das';}
  if (!Object.hasOwn(names,page)) page = 'inicio';
  document.querySelectorAll('nav a').forEach(link => {
    if (link.hash === '#' + page) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  app.dataset.view = page;
  if (page === 'inicio') return home();
  if (page === 'config') return settings();
  const catalog = page === 'produtos' || page === 'clientes';
  const label = {produtos:'Adicionar produto', clientes:'Adicionar cliente', orcamentos:'Criar orçamento', pedidos:'Registrar pedido'};
  app.innerHTML = header(names[page], addButton(label[page])) + searchBar(!catalog);
  drawResults();
  window.scrollTo(0,0);
}
function home() {
  const period = date().slice(0,7);
  const sales = db.pedidos.filter(record => record.date.startsWith(period));
  const monthLabel = new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'}).format(new Date());
  const shortcuts = [
    ['orcamentos','Crie e consulte propostas'],['pedidos','Registre suas vendas'],
    ['clientes','Consulte seus contatos'],['produtos','Acesse seu catálogo']
  ];
  const quotes = db.orcamentos.filter(record => record.date.startsWith(period));
  const pending = quotes.reduce((total,record) => total + totals(record).total,0);
  app.innerHTML = header('Meu negócio', '<a class="header-shortcut" href="#config" aria-label="Configurações">' + icon('config') + '</a>') +
    `<section class="home-summary" aria-label="Resumo do mês">
    <div class="home-total"><p>Vendas em ${escape(monthLabel)}</p>
    <strong>${money(sales.reduce((sum,record) => sum + totals(record).total,0))}</strong>
    <small>${sales.length} ${sales.length === 1 ? 'pedido registrado' : 'pedidos registrados'}</small></div>
    <div class="home-quotes"><span>${icon('orcamentos')} Em orçamentos</span><strong>${money(pending)}</strong></div>
    </section><section class="home-workflows" aria-label="Atalhos"><h2>Acesso rápido</h2><div class="home-grid">
    ${shortcuts.map(([key,description]) => `<a class="card home-tile" href="#${key}"><span class="tool-icon">${icon(key)}</span>
      <div><h2>${names[key]}</h2><small>${description}</small></div><span class="shortcut-arrow" aria-hidden="true">›</span></a>`).join('')}</div></section>
    <a class="card das-shortcut" href="#impostos"><span class="tool-icon">${icon('calendar')}</span>
    <span><strong>DAS do MEI</strong><small>${db.das.length ? 'Consultar guias por competência' : 'Cadastrar valor da guia'}</small></span></a>`;
  window.scrollTo(0,0);
}
function drawResults() {
  const results = app.querySelector('#results');
  if (page === 'produtos' || page === 'clientes') {
    const isProduct = page === 'produtos';
    const entries = db[isProduct ? 'products' : 'clients'].filter(entry => matches(entry.name))
      .sort((a,b) => (descending ? -1 : 1) * a.name.localeCompare(b.name,'pt-BR'));
    results.innerHTML = entries.map(entry => `<section class="card catalog-entry">
      <span class="tool-icon">${icon(page)}</span><div><h2>${escape(entry.name)}</h2>
      <small>${escape(isProduct ? [entry.volume && entry.volume + ' mL',entry.region,entry.supplier].filter(Boolean).join(' · ') : entry.phone || entry.email)}</small>
      ${isProduct ? `<small>Custo ${money(entry.cost)}</small>` : ''}</div>
      <div class="catalog-end">${isProduct ? `<strong>${money(entry.price)}</strong>` : ''}
      <button data-action="edit" data-id="${escape(entry.id)}">Editar</button></div></section>`).join('') ||
      listEmpty(filter ? 'Nenhum resultado' : isProduct ? 'Ainda sem produtos' : 'Ainda sem clientes',
        filter ? 'Tente buscar por outro nome.' : isProduct ? 'Adicione um produto para usar nos seus orçamentos.' : 'Adicione um cliente para usar nos seus orçamentos e pedidos.');
    return;
  }
  const records = db[page].filter(record =>
    (!month || record.date.startsWith(month)) && matches(record.client.name + ' ' + record.number));
  const sum = records.reduce((total, record) => total + totals(record).total, 0);
  app.querySelector('#overview').innerHTML = `<section class="summary"><small>${page === 'orcamentos' ? 'Total orçado' : 'Total registrado'}</small>
    <strong>${money(sum)}</strong><small>${records.length} ${records.length === 1 ? 'registro' : 'registros'}</small></section>`;
  results.innerHTML = records.map(record => `<section class="card row"><div><h2>${escape(record.client.name)}</h2>
    <small>${escape(record.number)} · ${dateLabel(record.date)}</small></div><div><strong>${money(totals(record).total)}</strong></div>
    <div class="actions"><button data-action="view" data-id="${record.id}">Abrir</button></div></section>`).join('') ||
    listEmpty(filter ? 'Nenhum resultado' : page === 'orcamentos' ? 'Ainda sem orçamentos' : 'Ainda sem pedidos',
      filter ? 'Tente buscar por outro termo.' : page === 'orcamentos' ? 'Crie um orçamento para enviar ao cliente.' : 'Registre uma venda para acompanhar seus pedidos.');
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
    else db.products.push({...product,id:id()});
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
    const { logo, company, companyTaxId, companyAddress, companyContact } = db.settings;
    return {...data, items, client:{...db.clients.find(entry => entry.id === data.clientId)},
      company:{ logo, company, companyTaxId, companyAddress, companyContact },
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
  app.innerHTML = header(section?.[1] ?? 'Configurações', section ? '<button data-action="settings-back">Voltar</button>' : '');
  window.scrollTo(0,0);
  if (!section) {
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
    ${input('Contato','companyContact',settings.companyContact)}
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
    const {company,companyTaxId,companyAddress,companyContact} = data;
    Object.assign(db.settings,{company,companyTaxId,companyAddress,companyContact,logo});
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
function view(record) {
  const quote = page === 'orcamentos';
  const total = totals(record);
  const info = record.company;
  const person = record.client;
  const lines = content => content.filter(Boolean).map(value => `<p>${escape(value)}</p>`).join('');
  const logo = info.logo && /^data:image\/(png|jpeg|webp);base64,/.test(info.logo)
    ? `<img src="${escape(info.logo)}" alt="Logo da Videira Vinhoteca">` : '<img src="https://www.videiravinhoteca.shop/cdn/shop/t/20/assets/videira-logo.svg?v=126240621534845553191794356187" alt="Videira Vinhoteca">';
  doc.innerHTML = `<div class="preview-bar"><button data-action="close">Voltar</button>
    ${quote ? '<button class="primary" data-action="print">Imprimir / salvar PDF</button>' : ''}</div>
    <article class="doc"><header><div>${quote ? logo : ''}<h2>${escape(info.company)}</h2></div>
    <div><h1>${quote ? 'Orçamento' : 'Pedido'}</h1><p>${escape(record.number)} · ${dateLabel(record.date)}</p>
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
    ${quote ? '' : `<section class="card">${lines([total.fee == null ? 'Taxa a configurar' : 'Taxa de pagamento ' + money(total.fee),
      total.result != null ? 'Resultado estimado ' + money(total.result) : '',
      total.markup != null ? 'Markup ' + total.markup.toFixed(2).replace('.',',') + '%' : ''])}</section>`}
    <footer><a href="https://videiravinhoteca.shop">videiravinhoteca.shop</a></footer></article>`;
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
  if (action === 'all-periods') { month = ''; return show(); }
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
  if (event.target.id === 'filter') {filter = event.target.value; drawResults();}
  if (event.target.id === 'month') {
    month = event.target.value;
    app.querySelector('[data-action="all-periods"]').setAttribute('aria-pressed',String(!month));
    drawResults();
  }
});
window.addEventListener('hashchange',() => {
  if (accountKey) { filter = ''; activeSettings = ''; close(); show(); }
});

async function startSync() {
  const shell = document.querySelector('.shell');
  const access = document.querySelector('#access');
  const card = access.querySelector('.access-card');
  const message = document.querySelector('#access-message');
  const accessTitle = document.querySelector('#access-title');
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
    const client = createClient(url,publishableKey);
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
    const signIn = document.createElement('div');
    const setup = document.createElement('form');
    setup.hidden = true;
    setup.innerHTML = '<label>Nova senha<input name="password" type="password" autocomplete="new-password" minlength="6" required></label>' +
      '<label>Confirmar senha<input name="confirmation" type="password" autocomplete="new-password" minlength="6" required></label>' +
      '<button class="primary">Criar senha e entrar</button>';
    card.append(signIn,setup);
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
            : 'Não foi possível entrar. Confira a senha ou use o link de acesso por e-mail.';
          else passwordForm.reset();
        } catch {
          message.textContent = 'Não foi possível conectar. Tente novamente.';
        } finally {
          button.disabled = false;
        }
      };
      signIn.append(passwordForm);
      const emailAccess = document.createElement('details');
      emailAccess.className = 'access-link';
      emailAccess.innerHTML = '<summary>Primeiro acesso ou acesso por e-mail</summary>';
      const form = document.createElement('form');
      form.innerHTML = '<label>E-mail autorizado<input name="email" type="email" autocomplete="email" required></label>' +
        '<button class="primary">Enviar link de acesso</button>';
      form.onsubmit = async event => {
        event.preventDefault();
        const button = form.querySelector('button');
        button.disabled = true;
        try {
          const {error} = await client.auth.signInWithOtp({
            email:form.elements.email.value.trim(),
            options:{shouldCreateUser:false,emailRedirectTo:location.origin + '/acesso'}
          });
          if (error?.code === 'over_email_send_rate_limit') {
            message.textContent = 'O serviço atingiu o limite de e-mails. Aguarde a liberação do envio antes de solicitar outro link.';
          } else if (error?.code === 'over_request_rate_limit' || error?.status === 429) {
            message.textContent = 'Houve muitas tentativas recentes. Aguarde um pouco antes de pedir outro link.';
          } else if (error) {
            message.textContent = 'Não foi possível enviar o link. Confira o e-mail autorizado e tente novamente.';
          } else {
            paste.open = installed;
            message.textContent = 'Confira seu e-mail. O link pode levar alguns instantes para chegar.';
          }
        } catch {
          message.textContent = 'Não foi possível enviar o link. Tente novamente.';
        } finally {
          button.disabled = false;
        }
      };
      const paste = document.createElement('details');
      paste.className = 'access-link';
      paste.innerHTML = '<summary>Usar o link dentro deste app</summary>' +
        '<p>No e-mail, toque e segure o botão de acesso, copie o endereço sem abri-lo e cole aqui. O link só funciona uma vez.</p>' +
        '<form><label>Link recebido por e-mail<input name="link" type="url" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>' +
        '<button class="primary">Entrar neste app</button></form>';
      const redeem = paste.querySelector('form');
      redeem.onsubmit = async event => {
        event.preventDefault();
        const field = redeem.elements.link;
        const button = redeem.querySelector('button');
        let link;
        try { link = new URL(field.value.trim()); } catch {}
        const token = link?.searchParams.get('token') ?? link?.searchParams.get('token_hash');
        const type = link?.searchParams.get('type');
        if (link?.origin !== new URL(url).origin || link.pathname !== '/auth/v1/verify' ||
          !token || !['signup','magiclink','email'].includes(type)) {
          message.textContent = 'Cole o endereço original do botão no e-mail de acesso.';
          return;
        }
        field.value = '';
        button.disabled = true;
        try {
          const {error} = await client.auth.verifyOtp({token_hash:token,type});
          if (error) message.textContent = 'O link venceu ou já foi usado. Peça um novo e copie antes de abrir.';
        } catch {
          message.textContent = 'Não foi possível confirmar o link. Tente novamente.';
        } finally {
          button.disabled = false;
        }
      };
      emailAccess.append(form,paste);
      signIn.append(emailAccess);
    }
    let accessCheck = 0;
    let savingPassword = false;
    async function checkAccess(session) {
      const check = ++accessCheck;
      if (!session) {
        setup.hidden = true;
        signIn.hidden = false;
        accessTitle.textContent = 'Painel privado';
        lock(canSignIn ? 'Entre com a senha ou confirme o primeiro acesso por e-mail.' : 'Acesso restrito.');
        return;
      }
      try {
        const user = session.user.id;
        const {data,error} = await client.from('invoice_owner').select('user_id,password_ready').eq('user_id',user).maybeSingle();
        if (accessCheck !== check) return;
        if (error || !data) return lock(error ? 'Não foi possível confirmar o acesso.' : 'Esta conta não tem acesso ao painel.');
        if (!data.password_ready) {
          if (!savingPassword) {
            lock('Escolha a senha que você usará nos próximos acessos.');
            signIn.hidden = true;
            setup.hidden = false;
            accessTitle.textContent = 'Crie sua senha';
          }
          return;
        }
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
        setup.reset();
        show();
        access.hidden = true;
        shell.hidden = false;
        workspace.setOwner(user);
      } catch {
        if (accessCheck === check) lock('Não foi possível abrir o painel.');
      }
    }
    setup.onsubmit = async event => {
      event.preventDefault();
      const {password,confirmation} = values(setup);
      if (password !== confirmation) {
        message.textContent = 'As senhas precisam ser iguais.';
        return;
      }
      const button = setup.querySelector('button');
      button.disabled = true;
      savingPassword = true;
      try {
        const {error} = await client.auth.updateUser({password});
        if (error && error.code !== 'same_password') {
          message.textContent = error.code === 'weak_password' ? 'Escolha uma senha mais forte.'
            : error.code === 'reauthentication_needed' ? 'Confirme o acesso com um novo link antes de criar a senha.'
            : 'Não foi possível salvar a senha. Confira os requisitos ou tente novamente.';
          if (error.code === 'reauthentication_needed' && canSignIn) {
            setup.hidden = true;
            signIn.hidden = false;
          }
          return;
        }
        const {data:{session}} = await client.auth.getSession();
        if (!session) throw new Error('session ended');
        const {data,error:saveError} = await client.from('invoice_owner')
          .update({password_ready:true}).eq('user_id',session.user.id).select('password_ready').maybeSingle();
        if (saveError) throw saveError;
        if (!data) {
          const {data:current,error} = await client.from('invoice_owner')
            .select('password_ready').eq('user_id',session.user.id).maybeSingle();
          if (error || !current?.password_ready) throw new Error('setup incomplete');
        }
        savingPassword = false;
        await checkAccess(session);
      } catch {
        message.textContent = 'Não foi possível concluir a configuração da senha. Tente novamente.';
      } finally {
        savingPassword = false;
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
