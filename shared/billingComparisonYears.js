// Available years come exclusively from the authorized invoice history.
export function billingComparisonYears(availableYears, from) {
    const startYear = Number(String(from || '').slice(0, 4));
    if (!Array.isArray(availableYears) || !Number.isInteger(startYear)) return [];
    return [...new Set(availableYears.map(Number).filter(year => Number.isInteger(year) && year >= 2000 && year < startYear))].sort((a, b) => b - a);
}
