export function buildDedupeKey(company, location) {
    const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
    return `${normalize(company)}::${normalize(location)}`;
}
