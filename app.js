(function () {
  const menuButton = document.getElementById("menu-toggle");
  const mobileMenu = document.getElementById("mobile-menu");
  const submitButton = document.getElementById("submit-btn");
  const status = document.getElementById("form-status");
  const form = document.querySelector(".contact-form");
  const planSelect = document.getElementById("plan");
  const planButtons = document.querySelectorAll("[data-plan]");

  if (planSelect) {
    const queryPlan = new URLSearchParams(window.location.search).get("plan");
    if (queryPlan && Array.from(planSelect.options).some(option => option.value === queryPlan)) {
      planSelect.value = queryPlan;
    }
  }

  if (menuButton && mobileMenu) {
    menuButton.addEventListener("click", function () {
      const expanded = menuButton.getAttribute("aria-expanded") === "true";
      menuButton.setAttribute("aria-expanded", String(!expanded));
      mobileMenu.classList.toggle("open", !expanded);
      menuButton.textContent = expanded ? "Menu" : "Close";
    });

    mobileMenu.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        menuButton.setAttribute("aria-expanded", "false");
        mobileMenu.classList.remove("open");
        menuButton.textContent = "Menu";
      });
    });
  }

  if (form && status && submitButton) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const details = new FormData(form);
      const selectedPlan = planSelect.options[planSelect.selectedIndex].text;
      const subject = "Nelson Grey advisory inquiry: " + selectedPlan;
      const body = [
        "Name: " + details.get("name"),
        "Work email: " + details.get("email"),
        "Role: " + details.get("persona"),
        "Service: " + selectedPlan,
        "",
        details.get("message")
      ].join("\n");
      status.textContent = "Your email draft is ready to open. Review and send it in your email app, or email Mark directly.";
      window.location.href = "mailto:mark.a.nelson@outlook.com?subject=" +
        encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    });
  }

  const tabList = document.querySelector(".deliverable-tabs");
  if (tabList) {
    const tabs = Array.from(tabList.querySelectorAll('[role="tab"]'));
    function activateTab(tab, updateHash) {
      tabs.forEach(function (item) {
        const active = item === tab;
        item.setAttribute("aria-selected", String(active));
        item.tabIndex = active ? 0 : -1;
        document.getElementById(item.getAttribute("aria-controls")).hidden = !active;
      });
      if (updateHash) {
        history.replaceState(null, "", "#" + tab.getAttribute("aria-controls"));
      }
    }
    function tabFromHash() {
      return tabs.find(tab => "#" + tab.getAttribute("aria-controls") === window.location.hash) || tabs[0];
    }
    tabs.forEach(function (tab, index) {
      tab.addEventListener("click", function () { activateTab(tab, true); });
      tab.addEventListener("keydown", function (event) {
        let next;
        if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
        else if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabs.length - 1;
        else return;
        event.preventDefault();
        activateTab(tabs[next], true);
        tabs[next].focus();
      });
    });
    activateTab(tabFromHash(), false);
    tabList.hidden = false;
    window.addEventListener("hashchange", function () { activateTab(tabFromHash(), false); });
  }

  if (planSelect && planButtons.length) {
    planButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        const plan = button.getAttribute("data-plan");
        if (plan) {
          planSelect.value = plan;
        }
      });
    });
  }

  const sections = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("in-view");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14 }
    );

    sections.forEach(function (item) {
      observer.observe(item);
    });
  } else {
    sections.forEach(function (item) {
      item.classList.add("in-view");
    });
  }
})();
