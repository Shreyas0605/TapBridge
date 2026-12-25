export function load(): any {
  try {
    return JSON.parse(localStorage.getItem('tapbridge.v1') ?? 'null');
  } catch {
    return null;
  }
}
export function save(v: unknown) {
  try {
    localStorage.setItem('tapbridge.v1', JSON.stringify(v));
  } catch {}
}
