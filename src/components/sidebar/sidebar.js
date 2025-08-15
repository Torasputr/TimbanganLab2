(function () {
  const links = document.querySelectorAll(".sidebar .nav-link");
  if (!links.length) return;
  const path = window.location.pathname.replace(/\\/g, "/");

  links.forEach((a) => {
    // bandingkan bagian setelah "/pages/" biar robust
    const norm = (s) => (s || "").split("/pages/").pop();
    if (norm(path).endsWith(norm(a.getAttribute("href")))) {
      a.classList.add("active");
    }
  });
})();
