(function () {
  try {
    var saved =
      localStorage.getItem('stator_theme') ||
      localStorage.getItem('omniconvert_theme') ||
      'system';
    var prefersDark =
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = saved === 'dark' || (saved === 'system' && prefersDark);
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#101112' : '#FAF9F7');
    }
  } catch (e) {}
})();
