declare const pc: any;
const at = Date.now();
pc.onLabels((l: { helping: string; stop: string }) => {
  document.getElementById('who')!.textContent = l.helping;
  document.getElementById('stop')!.textContent = l.stop;
});
document.getElementById('stop')!.addEventListener('click', () => pc.stop());
setInterval(() => {
  const s = Math.floor((Date.now() - at) / 1000);
  document.getElementById('time')!.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}, 1000);
export {};
