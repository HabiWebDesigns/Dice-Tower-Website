/* ---------- Featured TCG gallery ---------- */
function initTcgGallery() {
  const carousel = document.getElementById("tcgCarousel");
  if (!carousel) return;
  const slides = [...carousel.querySelectorAll("[data-tcg-slide]")];
  const tabs = [...carousel.querySelectorAll("[data-tcg-tab]")];
  const intervalMs = 6000;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let activeIndex = 0;
  let timer = null;

  const stopAutoplay = () => {
    window.clearInterval(timer);
    timer = null;
  };
  const startAutoplay = () => {
    stopAutoplay();
    if (reducedMotion.matches || document.hidden) return;
    timer = window.setInterval(() => showSlide(activeIndex + 1), intervalMs);
  };
  const showSlide = index => {
    activeIndex = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => {
      const active = i === activeIndex;
      slide.classList.toggle("is-active", active);
      slide.setAttribute("aria-hidden", String(!active));
      slide.inert = !active;
    });
    tabs.forEach((tab, i) => {
      const active = i === activeIndex;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    startAutoplay();
  };

  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => showSlide(i));
    tab.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      const nextIndex = (i + direction + tabs.length) % tabs.length;
      showSlide(nextIndex);
      tabs[nextIndex].focus();
    });
  });
  document.addEventListener("visibilitychange", startAutoplay);
  reducedMotion.addEventListener("change", startAutoplay);
  startAutoplay();
}


initTcgGallery();
