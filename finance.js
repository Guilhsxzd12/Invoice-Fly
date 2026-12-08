export const MARKUP = 25;

export const channels = {
  site: 'Stone · E-commerce',
  link: 'Stone · Link de pagamento'
};

export const brands = ['Visa', 'Mastercard', 'Elo', 'Amex'];

const credit = {
  site: [4.04, 7.11, 9.25, 10.85],
  link: [4.19, 7.26, 9.40, 11.00]
};

export const initialRates = Object.entries(credit).flatMap(([channel, values]) =>
  brands.flatMap(brand => {
    const rows = values.map((percent, index) => ({ channel, brand, method:'credito', installments:index + 1, percent }));
    if (brand === 'Amex') {
      rows.push({ channel, brand, method:'credito', installments:5, percent:channel === 'site' ? 12.18 : 12.33 });
    } else {
      rows.push({channel, brand, method:'debito', installments:1, percent:5});
    }
    return rows;
  }).concat({channel, brand:'', method:'boleto', installments:1, fixed:199})
);

export const asCents = value => Math.round(Number(value || 0) * 100);
export const money = cents => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents / 100);
export const decimal = cents => cents == null ? '' : (cents / 100).toFixed(2);

export function rateFor(rates, {channel, brand, method, installments}) {
  if (method === 'dinheiro') return {fixed:0};
  const card = method === 'credito' || method === 'debito';
  return rates.find(rate => rate.channel === channel && rate.method === method &&
    rate.brand === (card ? brand : '') && rate.installments === (method === 'credito' ? Number(installments) : 1));
}

export function packaging(settings) {
  const { bubblePrice, bubbleWidth, bubbleLength, cutWidth, cutLength, tapePrice, tapeLength, tapeUse } = settings;
  const configured = Number.isFinite(bubblePrice) && Number.isFinite(tapePrice) && bubbleWidth > 0 && bubbleLength > 0 && tapeLength > 0 &&
    cutWidth > 0 && cutWidth <= bubbleWidth && cutLength > 0 && cutLength <= bubbleLength && tapeUse > 0;
  if (!configured) return null;
  return Math.ceil(bubblePrice * (cutWidth * cutLength) / (bubbleWidth * bubbleLength) + tapePrice * tapeUse / tapeLength);
}

export function productPackaging(product, settings) {
  return product.packaging ?? packaging(settings);
}

export function catalogPrice(cost, rates) {
  return rates.reduce((price, rate) => Math.max(price, suggest(cost,rate)), suggest(cost,{}));
}

export function suggest(cost, rate) {
  if (!rate) return null;
  const target = Math.ceil(cost * (100 + MARKUP) / 100) + (rate.fixed ?? 0);
  return Math.ceil(target * 10000 / (10000 - Math.round((rate.percent ?? 0) * 100)));
}

export function totals(record) {
  const subtotal = record.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const cost = record.items.reduce((sum, item) => sum + (item.cost + (item.packaging ?? 0) + (item.tax ?? 0)) * item.quantity, 0);
  const total = subtotal - record.discount + record.shipping;
  const fee = record.rate ? Math.round(total * (record.rate.percent ?? 0) / 100) + (record.rate.fixed ?? 0) : null;
  const net = fee == null ? null : total - fee;
  const result = net == null || record.items.some(item => item.packaging == null) ? null : net - cost - record.shippingCost;
  const base = cost + record.shippingCost;
  return { subtotal,total,fee,net,result,markup:result == null || !base ? null : result / base * 100 };
}
