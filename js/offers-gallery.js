(() => {
  const carousel = document.querySelector("[data-offers-carousel]");
  if (!carousel) return;

  const slides = [...carousel.querySelectorAll("[data-offer-slide]")];
  const tabs = [...carousel.querySelectorAll("[data-offer-tab]")];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const intervalMs = 6500;
  let activeIndex = 0;
  let timer = null;
  let pointerInside = false;
  let focusInside = false;

  const stopAutoplay = () => {
    window.clearInterval(timer);
    timer = null;
  };

  const startAutoplay = () => {
    stopAutoplay();
    if (reducedMotion.matches || document.hidden || pointerInside || focusInside) return;
    timer = window.setInterval(() => showSlide(activeIndex + 1), intervalMs);
  };

  const showSlide = index => {
    activeIndex = (index + slides.length) % slides.length;
    slides.forEach((slide, slideIndex) => {
      const active = slideIndex === activeIndex;
      slide.classList.toggle("is-active", active);
      slide.setAttribute("aria-hidden", String(!active));
      slide.inert = !active;
    });
    tabs.forEach((tab, tabIndex) => {
      const active = tabIndex === activeIndex;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    startAutoplay();
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => showSlide(index));
    tab.addEventListener("keydown", event => {
      let nextIndex = index;
      if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") nextIndex = 0;
      else if (event.key === "End") nextIndex = tabs.length - 1;
      else return;
      event.preventDefault();
      showSlide(nextIndex);
      tabs[nextIndex].focus();
    });
  });

  carousel.addEventListener("pointerenter", () => {
    pointerInside = true;
    stopAutoplay();
  });
  carousel.addEventListener("pointerleave", () => {
    pointerInside = false;
    startAutoplay();
  });
  carousel.addEventListener("focusin", () => {
    focusInside = true;
    stopAutoplay();
  });
  carousel.addEventListener("focusout", event => {
    if (carousel.contains(event.relatedTarget)) return;
    focusInside = false;
    startAutoplay();
  });
  document.addEventListener("visibilitychange", startAutoplay);
  reducedMotion.addEventListener("change", startAutoplay);
  startAutoplay();
})();
