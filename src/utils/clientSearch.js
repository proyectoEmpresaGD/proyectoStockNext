// Los nombres y códigos son datos del ERP y nunca se traducen.
export function normalizeClientSearchText(value) {
    return String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, ' ');
}

export function getDistinctCommercialName(client) {
    const name = String(client?.nomcomer ?? '').trim();
    const normalized = normalizeClientSearchText(name);
    return normalized && normalized !== normalizeClientSearchText(client?.razclien) ? name : '';
}

export function matchesClientSearch(client, term) {
    const searched = normalizeClientSearchText(term);
    const haystack = normalizeClientSearchText([client.razclien, client.nomcomer, client.codclien].filter(Boolean).join(' '));
    return searched.split(' ').every(part => haystack.includes(part))
        || haystack.replaceAll(' ', '').includes(searched.replaceAll(' ', ''));
}
