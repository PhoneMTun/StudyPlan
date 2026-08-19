export function isEditableTarget(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return !['button', 'checkbox', 'radio', 'range', 'file', 'submit', 'reset', 'color'].includes(type);
  }
  return Boolean(el.isContentEditable);
}

export function focusSearchInput() {
  const inputs = [...document.querySelectorAll('[data-search-input]')];
  const visible = inputs.find((el) => el.offsetParent !== null) || inputs[0];
  if (!visible) return;
  visible.focus();
  visible.select();
}
