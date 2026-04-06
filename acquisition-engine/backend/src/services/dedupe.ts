export function buildDedupeKey(company: string, location: string) {
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${normalize(company)}::${normalize(location)}`;
}
