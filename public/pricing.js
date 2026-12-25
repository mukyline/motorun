// Works out a quick-sale price from similar adverts.
export function readPrices(text = '') {
  return text.split('\n')
    .map((line) => Number(line.replace(/,/g, '').match(/\d+(?:\.\d+)?/)?.[0]))
    .filter((n) => n >= 100 && n <= 1000000);
}

export function priceCheck(prices, { bought = 0, prep = 0, other = 0 }, undercut = 0) {
  if (prices.length < 3) return { error: 'Add the prices of at least three similar cars, one per line.' };
  const p = [...prices].sort((a, b) => a - b), mid = p.length >> 1;
  const lowest = p[0], highest = p[p.length - 1], middle = p.length % 2 ? p[mid] : (p[mid - 1] + p[mid]) / 2;
  const spent = bought + prep + other, suggested = lowest - undercut;
  if (suggested <= 0) return { error: 'The amount below the cheapest is more than the cheapest price. Lower it and try again.' };
  const profit = suggested - spent, warnings = [];
  if (lowest < middle * 0.7) warnings.push('The cheapest advert is far below the others. Check it is really a similar car.');
  if (profit < 0) warnings.push('You would lose money at this price.');
  return { suggested, profit, margin: Math.round((profit / suggested) * 1000) / 10, spent, count: p.length, lowest, middle, highest, atMiddle: { profit: middle - spent }, warnings };
}
