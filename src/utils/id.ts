let counter = 0;

export function generateId(prefix = 'id'): string {
  counter = (counter + 1) % 1000000;
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  const seq = counter.toString(36);
  return `${prefix}_${ts}_${rand}${seq}`;
}
