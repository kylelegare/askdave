for (const button of document.querySelectorAll('[data-copy]')) {
  button.hidden = false;
  const label = button.textContent;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(document.getElementById(button.dataset.copy).textContent.trim());
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Select the text to copy it';
    }
    setTimeout(() => { button.textContent = label; }, 2000);
  });
}
