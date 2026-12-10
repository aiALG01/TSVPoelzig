// Lädt content/neuigkeiten.json (gepflegt über /admin, Decap CMS) und rendert
// Neuigkeiten-Karten. Kein Build-Schritt: die Datei wird direkt im Browser
// geladen und die Karten werden clientseitig eingefügt.
(function () {
  var CATEGORY_LABEL = {
    verein: "Verein",
    spielbericht: "Spielbericht",
    termin: "Termin",
  };

  var CATEGORY_PHOTOSLOT = {
    verein: "ps-verein",
    spielbericht: "ps-spielbericht",
    termin: "ps-termin",
  };

  var EXCERPT_LIMIT = 180;

  // Bildposition auf der Detailseite, wählbar im Admin-Bereich.
  // "oben" ist Standard: der Text beginnt dann unter dem Bild.
  var IMAGE_POSITIONS = ["oben", "links", "rechts", "unten"];

  function formatDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  }

  function escapeHtml(str) {
    var div = document.createElement("div");
    div.textContent = str == null ? "" : String(str);
    return div.innerHTML;
  }

  function truncateAtWord(text, limit) {
    if (text.length <= limit) return text;
    var cut = text.slice(0, limit);
    var lastSpace = cut.lastIndexOf(" ");
    if (lastSpace > 0) cut = cut.slice(0, lastSpace);
    return cut + "…";
  }

  function slugifyText(str) {
    return (str || "")
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "beitrag";
  }

  function itemSlug(item) {
    var datePart = (item.date || "").slice(0, 10);
    return (datePart ? datePart + "-" : "") + slugifyText(item.title);
  }

  function detailUrl(item) {
    return "neuigkeit.html?s=" + encodeURIComponent(itemSlug(item));
  }

  // Der Beitragstext kommt entweder als reiner Text (ältere Beiträge,
  // Absätze per Leerzeile) oder als einfaches HTML aus dem Text-Editor im
  // Admin-Bereich (fett, kursiv, unterstrichen, Absätze, Zeilenumbrüche).
  // HTML wird hier streng gefiltert: nur diese Tags, keine Attribute.
  var ALLOWED_TAGS = { P: "p", BR: "br", STRONG: "strong", B: "strong", EM: "em", I: "em", U: "u", DIV: "p" };

  function looksLikeHtml(text) {
    return /<\/?(p|br|strong|b|em|i|u|div)\b[^>]*>/i.test(text || "");
  }

  function sanitizeNode(node) {
    var out = "";
    node.childNodes.forEach(function (child) {
      if (child.nodeType === 3) {
        out += escapeHtml(child.nodeValue);
      } else if (child.nodeType === 1) {
        var tag = ALLOWED_TAGS[child.tagName];
        var inner = sanitizeNode(child);
        if (!tag) out += inner;
        else if (tag === "br") out += "<br>";
        else out += "<" + tag + ">" + inner + "</" + tag + ">";
      }
    });
    return out;
  }

  function sanitizeHtml(html) {
    var doc = new DOMParser().parseFromString("<body>" + html + "</body>", "text/html");
    return sanitizeNode(doc.body)
      .replace(/<p>(\s|<br>)*<\/p>/g, "<p><br></p>")
      .replace(/(<p><br><\/p>)+$/g, "");
  }

  // Reiner Text (für Kurzvorschau auf Karten): Formatierungen entfallen,
  // Absätze werden zu Leerzeichen.
  function plainText(text) {
    if (!text) return "";
    if (!looksLikeHtml(text)) return text;
    var doc = new DOMParser().parseFromString(
      "<body>" + text.replace(/<br\s*\/?>|<\/(p|div)>/gi, " ") + "</body>", "text/html"
    );
    return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
  }

  // Erhält Absätze/Zeilenumbrüche aus dem Textfeld (so, wie im CMS
  // eingegeben), statt sie wie in einem einzelnen <p> zu einer Zeile
  // zusammenzufalten.
  function formatBodyHtml(text) {
    if (!text) return "";
    if (looksLikeHtml(text)) return sanitizeHtml(text);
    return text
      .split(/\n\s*\n/)
      .map(function (para) { return para.trim(); })
      .filter(function (para) { return para.length > 0; })
      .map(function (para) {
        return "<p>" + escapeHtml(para).replace(/\n/g, "<br>") + "</p>";
      })
      .join("");
  }

  function excerptHtml(excerpt, item) {
    excerpt = plainText(excerpt);
    if (!excerpt) return "";
    if (excerpt.length <= EXCERPT_LIMIT) {
      return "<p>" + escapeHtml(excerpt) + "</p>";
    }
    var short = truncateAtWord(excerpt, EXCERPT_LIMIT);
    return (
      "<p>" + escapeHtml(short) +
      ' <a class="news-more-toggle" href="' + detailUrl(item) + '">Weiterlesen</a>' +
      "</p>"
    );
  }

  function terminInfoHtml(item, tagName, className) {
    var parts = [];
    if (item.zeit) parts.push(escapeHtml(item.zeit));
    if (item.ort) parts.push(escapeHtml(item.ort));
    if (parts.length === 0) return "";
    return "<" + tagName + ' class="' + className + '">' + parts.join(" · ") + "</" + tagName + ">";
  }

  function terminMetaPillsHtml(item) {
    var pills = "";
    if (item.zeit) {
      pills += '<span class="termin-meta-item"><span class="termin-meta-label">Uhrzeit</span>' + escapeHtml(item.zeit) + "</span>";
    }
    if (item.ort) {
      pills += '<span class="termin-meta-item termin-meta-ort"><span class="termin-meta-label">Ort</span>' + escapeHtml(item.ort) + "</span>";
    }
    return pills ? '<div class="termin-meta">' + pills + "</div>" : "";
  }

  function cardHtml(item) {
    var cat = item.category in CATEGORY_LABEL ? item.category : "verein";
    var photoslot = CATEGORY_PHOTOSLOT[cat];
    var href = detailUrl(item);
    var imageHtml = item.image
      ? '<img src="' + escapeHtml(item.image) + '" alt="">'
      : '<div class="photoslot ' + photoslot + '"><span class="tag">Foto folgt</span></div>';
    return (
      '<article class="news-card">' +
      '<a class="thumb" href="' + href + '">' + imageHtml + "</a>" +
      '<div class="body">' +
      '<span class="news-cat ' + cat + '">' + CATEGORY_LABEL[cat] + "</span>" +
      '<h3><a href="' + href + '">' + escapeHtml(item.title || "Ohne Titel") + "</a></h3>" +
      excerptHtml(item.excerpt, item) +
      terminInfoHtml(item, "span", "news-termin-info") +
      '<span class="news-date">' + formatDate(item.date) + "</span>" +
      "</div>" +
      "</article>"
    );
  }

  function termineRowHtml(item) {
    var hasImage = !!item.image;
    var href = detailUrl(item);
    var imageHtml = hasImage
      ? '<a class="termin-photo-link" href="' + href + '"><img class="termin-photo" src="' + escapeHtml(item.image) + '" alt="" loading="lazy"></a>'
      : "";
    return (
      '<article class="termin-row">' +
      '<div class="termin-head">' +
      '<span class="termin-date">' + formatDate(item.termin_datum || item.date) + "</span>" +
      '<h3 class="termin-title"><a href="' + href + '">' + escapeHtml(item.title || "Ohne Titel") + "</a></h3>" +
      terminMetaPillsHtml(item) +
      "</div>" +
      '<div class="termin-body' + (hasImage ? "" : " no-image") + '">' +
      imageHtml +
      '<div class="termin-desc">' +
      excerptHtml(item.excerpt, item) +
      "</div>" +
      "</div>" +
      "</article>"
    );
  }

  function renderInto(container, items, opts) {
    opts = opts || {};
    var filtered = items;
    if (opts.category) {
      // Neben der passenden Kategorie zählt auch jeder Beitrag mit
      // ausgefülltem Termin-Feld (Zeit/Ort) als Termin, unabhängig von
      // seiner eigentlichen Kategorie (z. B. ein Spielbericht mit Anstoßzeit).
      filtered = filtered.filter(function (i) {
        return i.category === opts.category || !!(i.zeit || i.ort);
      });
    }
    if (opts.excludeCategory) {
      filtered = filtered.filter(function (i) { return i.category !== opts.excludeCategory; });
    }
    // Auf der Termine-Seite (layout "rows") zählt für die Reihenfolge das
    // tatsächliche Veranstaltungsdatum (termin_datum), falls gesetzt –
    // sonst würde ein nachträglich veröffentlichter Spielbericht an seinem
    // Veröffentlichungsdatum einsortiert statt am Datum der Veranstaltung.
    var useTerminDatum = opts.layout === "rows";
    var sorted = filtered.slice().sort(function (a, b) {
      var da = useTerminDatum ? (a.termin_datum || a.date) : a.date;
      var db = useTerminDatum ? (b.termin_datum || b.date) : b.date;
      var diff = new Date(da || 0) - new Date(db || 0);
      return opts.sort === "asc" ? diff : -diff;
    });
    if (opts.limit) sorted = sorted.slice(0, opts.limit);

    if (sorted.length === 0) {
      container.outerHTML = emptyStateHtml(opts.emptyText);
      return;
    }
    if (opts.layout === "rows") {
      container.innerHTML = sorted.map(termineRowHtml).join("");
    } else {
      renderMasonry(container, sorted);
    }
  }

  // Kachel-Layout mit natürlicher Bildhöhe: Die erste Reihe wird von
  // links nach rechts gefüllt (neuester Beitrag links). Ab der zweiten
  // Reihe kommt jeder nächste Beitrag in die Spalte, die gerade am
  // weitesten oben endet – je aktueller ein Beitrag, desto weiter oben
  // steht er also. Sobald ein Bild geladen ist (echte Höhe bekannt), und
  // bei Breitenänderung wird neu verteilt.
  var MASONRY_QUERY = window.matchMedia("(max-width: 860px)");

  function columnCount() {
    return MASONRY_QUERY.matches ? 1 : 3;
  }

  function renderMasonry(container, items) {
    var holder = document.createElement("div");
    holder.innerHTML = items.map(cardHtml).join("");
    var cards = Array.prototype.slice.call(holder.children);

    function layout() {
      var n = columnCount();
      var cols = [];
      container.innerHTML = "";
      for (var c = 0; c < n; c++) {
        var col = document.createElement("div");
        col.className = "news-col";
        container.appendChild(col);
        cols.push(col);
      }
      cards.forEach(function (card, i) {
        var target = cols[0];
        if (i < n) {
          target = cols[i];
        } else {
          for (var k = 1; k < n; k++) {
            if (cols[k].offsetHeight < target.offsetHeight - 1) target = cols[k];
          }
        }
        target.appendChild(card);
      });
    }

    var pending = false;
    function relayout() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () { pending = false; layout(); });
    }

    layout();
    // Kartenhöhen ändern sich, wenn Bilder oder die Schrift nachladen:
    // dann neu verteilen.
    if ("ResizeObserver" in window) {
      var lastHeights = new Map();
      var ro = new ResizeObserver(function (entries) {
        var changed = entries.some(function (e) {
          var h = Math.round(e.contentRect.height);
          var before = lastHeights.get(e.target);
          lastHeights.set(e.target, h);
          return before !== undefined && before !== h;
        });
        if (changed) relayout();
      });
      cards.forEach(function (card) { ro.observe(card); });
    } else {
      cards.forEach(function (card) {
        var img = card.querySelector(".thumb img");
        if (img && !img.complete) {
          img.addEventListener("load", relayout);
          img.addEventListener("error", relayout);
        }
      });
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
    }
    if (MASONRY_QUERY.addEventListener) MASONRY_QUERY.addEventListener("change", relayout);
    else if (MASONRY_QUERY.addListener) MASONRY_QUERY.addListener(relayout);
  }

  function emptyStateHtml(text) {
    return (
      '<div class="news-empty">' +
      "<p><strong>" + (text || "Noch keine Neuigkeiten eingetragen.") + "</strong><br>" +
      "Sobald der Vorstand über <code>/admin</code> die erste Meldung veröffentlicht, erscheint sie hier.</p>" +
      "</div>"
    );
  }

  function detailNotFoundHtml() {
    return (
      "<p><strong>Dieser Beitrag wurde nicht gefunden.</strong><br>" +
      "Er wurde eventuell inzwischen bearbeitet oder entfernt.</p>" +
      '<p><a class="btn btn-ghost" href="neuigkeiten.html">Zurück zu Neuigkeiten</a></p>'
    );
  }

  function renderDetail(container, items) {
    var params = new URLSearchParams(window.location.search);
    var slug = params.get("s");
    var item = items.filter(function (i) { return itemSlug(i) === slug; })[0];
    if (!item) {
      container.innerHTML = detailNotFoundHtml();
      return;
    }

    document.title = (item.title || "Neuigkeit") + " – TSV 1861 Pölzig";

    var cat = item.category in CATEGORY_LABEL ? item.category : "verein";
    var pos = IMAGE_POSITIONS.indexOf(item.image_position) >= 0 ? item.image_position : "oben";
    var imageHtml = item.image
      ? '<img class="news-detail-image pos-' + pos + '" src="' + escapeHtml(item.image) + '" alt="" loading="lazy">'
      : "";
    var bodyHtml = '<div class="news-detail-body">' + formatBodyHtml(item.excerpt) + "</div>";

    container.innerHTML =
      '<a class="btn btn-ghost news-detail-back" href="neuigkeiten.html">← Zurück zu Neuigkeiten</a>' +
      '<span class="news-cat ' + cat + '">' + CATEGORY_LABEL[cat] + "</span>" +
      "<h1>" + escapeHtml(item.title || "Ohne Titel") + "</h1>" +
      '<div class="news-detail-meta"><span class="news-date">' + formatDate(item.termin_datum || item.date) + "</span></div>" +
      terminMetaPillsHtml(item) +
      (pos === "unten" ? bodyHtml + imageHtml : imageHtml + bodyHtml);
  }

  document.addEventListener("DOMContentLoaded", function () {
    var containers = document.querySelectorAll("[data-news-list]");
    var detailContainer = document.querySelector("[data-news-detail]");
    if (containers.length === 0 && !detailContainer) return;

    fetch("content/neuigkeiten.json")
      .then(function (res) {
        if (!res.ok) throw new Error("Neuigkeiten konnten nicht geladen werden.");
        return res.json();
      })
      .then(function (data) {
        var items = (data && data.items) || [];
        containers.forEach(function (container) {
          renderInto(container, items, {
            limit: parseInt(container.getAttribute("data-news-limit"), 10) || null,
            category: container.getAttribute("data-news-category") || null,
            excludeCategory: container.getAttribute("data-news-exclude-category") || null,
            emptyText: container.getAttribute("data-news-empty-text") || null,
            layout: container.getAttribute("data-news-layout") || "grid",
            sort: container.getAttribute("data-news-sort") || "desc",
          });
        });
        if (detailContainer) renderDetail(detailContainer, items);
      })
      .catch(function () {
        containers.forEach(function (container) {
          container.outerHTML = emptyStateHtml();
        });
        if (detailContainer) detailContainer.innerHTML = detailNotFoundHtml();
      });
  });
})();
