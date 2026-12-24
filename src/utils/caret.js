// Phones put the caret wherever the tap falls, which on a short number is
// usually the left edge. Move it to the end, once now and once after the
// browser has placed its own caret.
export const caretToEnd = (input) => {
  const place = () => {
    if (document.activeElement !== input) return;
    const end = input.value.length;
    try { input.setSelectionRange(end, end); } catch { /* not a text field */ }
  };
  place();
  setTimeout(place, 0);
};
