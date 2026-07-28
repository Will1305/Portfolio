/**
 * ui-polish.js
 * Pequenos aprimoramentos de interface sem alterar conteúdo ou regras do site.
 */

document.addEventListener('DOMContentLoaded', () => {
  const header = document.querySelector('.site-header');
  if (header) {
    const updateHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 24);
    updateHeader();
    window.addEventListener('scroll', updateHeader, { passive: true });
  }

  document.querySelectorAll('.form-group input, .form-group textarea').forEach(field => {
    const group = field.closest('.form-group');
    if (!group) return;
    const update = () => {
      group.classList.remove('is-valid', 'is-invalid');
      if (!field.value.trim()) return;
      group.classList.add(field.checkValidity() ? 'is-valid' : 'is-invalid');
    };
    field.addEventListener('blur', update);
    field.addEventListener('input', () => {
      if (group.classList.contains('is-invalid') || group.classList.contains('is-valid')) update();
    });
  });
});
