(function () {
    const STORAGE_KEYS = {
        events: "planner.events",
        tasks: "planner.tasks",
        settings: "planner.settings"
    };

    const CATEGORY_COLORS = {
        work: "#4f46e5",
        personal: "#06b6d4",
        school: "#f59e0b",
        health: "#10b981",
        special: "#ec4899",
        default: "#94a3b8"
    };

    const TIME_STEP_MINUTES = 30;
    const TIME_START_MINUTES = 6 * 60;    // 06:00
    const TIME_END_MINUTES = 23 * 60 + 30; // 23:30

    const state = {
        events: load(STORAGE_KEYS.events, []),
        tasks: load(STORAGE_KEYS.tasks, []),
        settings: load(STORAGE_KEYS.settings, { theme: "light" }),
        selectedDate: new Date(),
        currentMonth: new Date(),
        currentView: "month"
    };

    const notified = new Set();
    const dayNames = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

    const el = {};

    document.addEventListener("DOMContentLoaded", () => {
        cacheElements();
        applyTheme(state.settings.theme || "light");
        bindActions();
        renderAll();
        setInterval(checkReminders, 30_000);
    });

    function cacheElements() {
        el.monthGrid = document.getElementById("monthGrid");
        el.weekStrip = document.getElementById("weekStrip");
        el.weekTimeline = document.getElementById("weekTimeline");
        el.dayList = document.getElementById("dayList");
        el.dayEvents = document.getElementById("dayEvents");
        el.dayTags = document.getElementById("dayTags");
        el.currentMonthLabel = document.getElementById("currentMonthLabel");
        el.currentDateLabel = document.getElementById("currentDateLabel");
        el.selectedDateLabel = document.getElementById("selectedDateLabel");
        el.eventForm = document.getElementById("eventForm");
        el.taskForm = document.getElementById("taskForm");
        el.taskList = document.getElementById("taskList");
        el.reminderList = document.getElementById("reminderList");
        el.btnToday = document.getElementById("btnToday");
        el.btnTheme = document.getElementById("btnTheme");
        el.statNext = document.getElementById("stat-next");
        el.statWeekLoad = document.getElementById("stat-week-load");
        el.statDone = document.getElementById("stat-done");
        el.monthView = document.getElementById("monthView");
        el.weekView = document.getElementById("weekView");
        el.dayView = document.getElementById("dayView");
        el.contextMenu = document.getElementById("dayContextMenu");
        el.startTime = document.getElementById("startTime");
        el.endTime = document.getElementById("endTime");
        el.durationChips = document.querySelectorAll("#durationChips .chip");
        el.allDayChk = document.getElementById("allDayChk");
    }

    function load(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    }

    function save() {
        localStorage.setItem(STORAGE_KEYS.events, JSON.stringify(state.events));
        localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(state.tasks));
        localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
    }

    function bindActions() {
        document.querySelectorAll(".view-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                document.querySelectorAll(".view-btn").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                state.currentView = btn.dataset.view;
                renderViews();
            });
        });

        populateTimeSelects();
        bindTimeControls();

        document.getElementById("prevRange")?.addEventListener("click", () => {
            shiftRange(-1);
        });
        document.getElementById("nextRange")?.addEventListener("click", () => {
            shiftRange(1);
        });

        el.btnToday?.addEventListener("click", () => {
            state.selectedDate = new Date();
            state.currentMonth = new Date();
            renderAll();
        });

        el.btnTheme?.addEventListener("click", () => {
            const next = state.settings.theme === "dark" ? "light" : "dark";
            applyTheme(next);
            state.settings.theme = next;
            save();
        });

        el.eventForm?.addEventListener("submit", handleEventSubmit);
        el.taskForm?.addEventListener("submit", handleTaskSubmit);

        document.addEventListener("click", hideContextMenu);
        document.addEventListener("contextmenu", e => {
            if (!e.target.closest(".day-cell")) {
                hideContextMenu();
            }
        });
    }

    function populateTimeSelects() {
        if (!el.startTime || !el.endTime) return;
        const opts = [];
        for (let m = TIME_START_MINUTES; m <= TIME_END_MINUTES; m += TIME_STEP_MINUTES) {
            const h = Math.floor(m / 60);
            const min = m % 60;
            const label = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
            opts.push(label);
        }
        const make = (value) => opts.map(o => `<option value="${o}" ${o === value ? "selected" : ""}>${o}</option>`).join("");
        el.startTime.innerHTML = make("09:00");
        el.endTime.innerHTML = make("10:00");
    }

    function bindTimeControls() {
        if (el.startTime) {
            el.startTime.addEventListener("change", () => {
                syncEndAfterStart();
            });
        }
        if (el.endTime) {
            el.endTime.addEventListener("change", () => {
                // keep but no-op, user override
            });
        }
        el.durationChips?.forEach(chip => {
            chip.addEventListener("click", () => {
                el.durationChips.forEach(c => c.classList.remove("active"));
                chip.classList.add("active");
                const mins = Number(chip.dataset.mins || 30);
                applyDuration(mins);
            });
        });
        el.allDayChk?.addEventListener("change", () => {
            const disabled = el.allDayChk.checked;
            [el.startTime, el.endTime].forEach(sel => { if (sel) sel.disabled = disabled; });
            el.durationChips?.forEach(c => c.disabled = disabled);
        });
    }

    function applyTheme(theme) {
        document.documentElement.setAttribute("data-theme", theme);
        if (el.btnTheme) {
            el.btnTheme.textContent = theme === "dark" ? "Aydınlık tema" : "Koyu tema";
        }
    }

    function shiftRange(direction) {
        if (state.currentView === "month") {
            state.currentMonth.setMonth(state.currentMonth.getMonth() + direction);
        } else if (state.currentView === "week") {
            state.selectedDate = addDays(state.selectedDate, 7 * direction);
            state.currentMonth = new Date(state.selectedDate);
        } else {
            state.selectedDate = addDays(state.selectedDate, direction);
            state.currentMonth = new Date(state.selectedDate);
        }
        renderAll();
    }

    function handleEventSubmit(e) {
        e.preventDefault();
        const data = new FormData(el.eventForm);
        const title = (data.get("title") || "").toString().trim();
        if (!title) return;

        const dateStr = data.get("date");
        const startStr = data.get("startTime");
        const endStr = data.get("endTime");
        const notes = data.get("notes")?.toString() || "";
        const category = data.get("category")?.toString() || "default";
        const reminder = data.get("reminder")?.toString();
        const allDay = data.get("allDay") === "on";

        const date = dateStr ? new Date(dateStr) : new Date();
        const start = buildDateTime(date, startStr || (allDay ? "00:00" : "09:00"));
        const end = buildDateTime(date, endStr || (allDay ? "23:59" : "10:00"));

        const newEvent = {
            id: crypto.randomUUID ? crypto.randomUUID() : `evt-${Date.now()}`,
            title,
            start: toLocalISO(start),
            end: toLocalISO(end),
            allDay,
            notes,
            category,
            reminderMinutes: reminder ? Number(reminder) : null
        };

        if (hasConflict(newEvent)) {
            alert("Bu saat aralığında başka bir etkinlik bulunuyor.");
        }

        state.events.push(newEvent);
        save();
        el.eventForm.reset();
        renderAll();
    }

    function hasConflict(event) {
        return state.events.some(e => {
            const sameDay = toDateKey(e.start) === toDateKey(event.start);
            if (!sameDay) return false;
            return rangesOverlap(e.start, e.end, event.start, event.end);
        });
    }

    function rangesOverlap(aStart, aEnd, bStart, bEnd) {
        return new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd);
    }

    function handleTaskSubmit(e) {
        e.preventDefault();
        const data = new FormData(el.taskForm);
        const title = (data.get("title") || "").toString().trim();
        if (!title) return;
        const date = data.get("date") ? new Date(data.get("date")) : null;

        state.tasks.push({
            id: crypto.randomUUID ? crypto.randomUUID() : `task-${Date.now()}`,
            title,
            date: date ? date.toISOString() : null,
            done: false
        });

        save();
        el.taskForm.reset();
        renderTasks();
        renderStats();
    }

    function renderAll() {
        renderHeader();
        renderViews();
        renderDayPanel();
        renderTasks();
        renderReminders();
        renderStats();
        syncEndAfterStart();
    }

    function renderHeader() {
        const monthFormatter = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric" });
        const dayFormatter = new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long" });
        el.currentMonthLabel.textContent = monthFormatter.format(state.currentMonth);
        el.currentDateLabel.textContent = dayFormatter.format(state.selectedDate);
        el.selectedDateLabel.textContent = dayFormatter.format(state.selectedDate);
        const dateInput = el.eventForm?.querySelector('input[name="date"]');
        if (dateInput) {
            dateInput.value = toDateKey(state.selectedDate);
        }
    }

    function renderViews() {
        toggleView(state.currentView);
        renderMonth();
        renderWeek();
        renderDayList();
    }

    function toggleView(view) {
        const map = { month: el.monthView, week: el.weekView, day: el.dayView };
        Object.values(map).forEach(v => v?.classList.add("d-none"));
        map[view]?.classList.remove("d-none");
    }

    function renderMonth() {
        if (!el.monthGrid) return;
        el.monthGrid.innerHTML = "";

        dayNames.forEach(name => {
            const hd = document.createElement("div");
            hd.className = "day-cell muted small p-2 day-name";
            hd.textContent = name;
            el.monthGrid.appendChild(hd);
        });

        const year = state.currentMonth.getFullYear();
        const month = state.currentMonth.getMonth();
        const firstDay = new Date(year, month, 1);
        const startOffset = (firstDay.getDay() + 6) % 7; // haftayı pazartesiden başlat
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        for (let i = 0; i < startOffset; i++) {
            const empty = document.createElement("div");
            empty.className = "day-cell muted";
            empty.innerHTML = `<span class="muted">•</span>`;
            el.monthGrid.appendChild(empty);
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const cellDate = new Date(year, month, day);
            const key = toDateKey(cellDate);
            const events = state.events.filter(e => toDateKey(e.start) === key).slice(0, 3);
            const cell = document.createElement("div");
            const isToday = toDateKey(cellDate) === toDateKey(new Date());
            const isSelected = toDateKey(cellDate) === toDateKey(state.selectedDate);
            cell.dataset.date = key;
            cell.className = `day-cell ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}`;
            cell.innerHTML = `
                <div class="d-flex justify-content-between align-items-start">
                    <span class="date-label">${day}</span>
                    <span class="muted">${dayNames[(cellDate.getDay() + 6) % 7]}</span>
                </div>
                <div class="d-flex flex-column gap-1">
                    ${events.map(ev => renderMiniEvent(ev)).join("")}
                </div>
            `;
            cell.addEventListener("click", () => {
                state.selectedDate = cellDate;
                renderAll();
            });
            cell.addEventListener("contextmenu", (ev) => {
                ev.preventDefault();
                setSelectedDate(cellDate);
                showContextMenu(ev, key);
            });
            el.monthGrid.appendChild(cell);
        }
    }

    function renderMiniEvent(ev) {
        const color = CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.default;
        return `<div class="d-flex align-items-center"><span class="badge-dot" style="background:${color}"></span><span class="text-truncate">${ev.title}</span></div>`;
    }

    function renderWeek() {
        if (!el.weekStrip || !el.weekTimeline) return;
        el.weekStrip.innerHTML = "";
        el.weekTimeline.innerHTML = "";
        const start = startOfWeek(state.selectedDate);

        for (let i = 0; i < 7; i++) {
            const day = addDays(start, i);
            const key = toDateKey(day);
            const events = state.events.filter(e => toDateKey(e.start) === key);
            const card = document.createElement("div");
            card.className = `week-day ${toDateKey(day) === toDateKey(state.selectedDate) ? "selected" : ""}`;
            card.innerHTML = `
                <div class="d-flex justify-content-between">
                    <strong>${dayNames[i]}</strong>
                    <span class="muted">${day.getDate()}</span>
                </div>
                <div class="small text-muted">${events.length} etkinlik</div>
            `;
            card.addEventListener("click", () => {
                state.selectedDate = day;
                renderAll();
            });
            el.weekStrip.appendChild(card);
        }

        const dayEvents = state.events
            .filter(e => {
                const d = new Date(e.start);
                return d >= start && d < addDays(start, 7);
            })
            .sort((a, b) => new Date(a.start) - new Date(b.start));

        if (!dayEvents.length) {
            el.weekTimeline.innerHTML = `<div class="text-muted">Bu haftaya ait etkinlik bulunmuyor.</div>`;
            return;
        }

        dayEvents.forEach(ev => {
            const wrap = document.createElement("div");
            wrap.className = "event-chip";
            wrap.innerHTML = `
                <div>
                    <div><strong>${ev.title}</strong></div>
                    <div class="event-meta">${formatTime(ev.start, ev.end)} · ${dayNames[(new Date(ev.start).getDay() + 6) % 7]}</div>
                </div>
                <span class="badge-dot" style="background:${CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.default}"></span>
            `;
            el.weekTimeline.appendChild(wrap);
        });
    }

    function renderDayList() {
        if (!el.dayList) return;
        const key = toDateKey(state.selectedDate);
        const events = state.events
            .filter(e => toDateKey(e.start) === key)
            .sort((a, b) => new Date(a.start) - new Date(b.start));

        el.dayList.innerHTML = events.length
            ? events.map(renderDayItem).join("")
            : `<div class="text-muted">Bu gün için etkinlik yok.</div>`;
    }

    function renderDayPanel() {
        if (!el.dayEvents || !el.dayTags) return;
        const key = toDateKey(state.selectedDate);
        const events = state.events
            .filter(e => toDateKey(e.start) === key)
            .sort((a, b) => new Date(a.start) - new Date(b.start));

        el.dayTags.innerHTML = events
            .reduce((set, ev) => set.add(ev.category || "default"), new Set())
            .size
            ? Array.from(new Set(events.map(e => e.category || "default")))
                  .map(c => `<span class="pill"><span class="badge-dot" style="background:${CATEGORY_COLORS[c] || CATEGORY_COLORS.default}"></span>${mapCategory(c)}</span>`)
                  .join("")
            : `<span class="text-muted">Etiket yok</span>`;

        el.dayEvents.innerHTML = events.length
            ? events
                  .map(ev => {
                      return `
                        <div class="day-row">
                            <div>
                                <div class="d-flex align-items-center gap-2">
                                    <span class="badge-dot" style="background:${CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.default}"></span>
                                    <strong>${ev.title}</strong>
                                </div>
                                <div class="text-muted small">${formatTime(ev.start, ev.end)}${ev.allDay ? " · tüm gün" : ""}</div>
                                ${ev.notes ? `<div class="small">${ev.notes}</div>` : ""}
                            </div>
                            <div class="d-flex gap-2">
                                <button class="btn btn-sm btn-outline-secondary" data-action="copy" data-id="${ev.id}">Kopyala</button>
                                <button class="btn btn-sm btn-outline-danger" data-action="delete" data-id="${ev.id}">Sil</button>
                            </div>
                        </div>`;
                  })
                  .join("")
            : `<div class="text-muted">Bu gün için plan yok, eklemeye başlayabilirsin.</div>`;

        el.dayEvents.querySelectorAll("button[data-action]").forEach(btn => {
            const id = btn.dataset.id;
            const action = btn.dataset.action;
            btn.addEventListener("click", () => {
                if (action === "delete") {
                    state.events = state.events.filter(ev => ev.id !== id);
                    save();
                    renderAll();
                }
                if (action === "copy") {
                    const ev = state.events.find(x => x.id === id);
                    if (!ev) return;
                    navigator.clipboard?.writeText(`${ev.title} - ${formatTime(ev.start, ev.end)}`);
                }
            });
        });
    }

    function renderDayItem(ev) {
        return `
            <div class="event-chip">
                <div>
                    <div><strong>${ev.title}</strong></div>
                    <div class="event-meta">${formatTime(ev.start, ev.end)}${ev.allDay ? " · tüm gün" : ""}</div>
                </div>
                <span class="badge-dot" style="background:${CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.default}"></span>
            </div>
        `;
    }

    function renderTasks() {
        if (!el.taskList) return;
        el.taskList.innerHTML = "";
        if (!state.tasks.length) {
            el.taskList.innerHTML = `<div class="text-muted">Henüz görev yok.</div>`;
            return;
        }
        state.tasks.forEach(task => {
            const row = document.createElement("div");
            row.className = `task-item ${task.done ? "done" : ""}`;
            row.innerHTML = `
                <div class="d-flex align-items-center gap-2">
                    <input type="checkbox" ${task.done ? "checked" : ""} data-id="${task.id}" />
                    <div>
                        <div>${task.title}</div>
                        ${task.date ? `<div class="small text-muted">${formatDate(task.date)}</div>` : ""}
                    </div>
                </div>
                <button class="btn btn-sm btn-outline-danger" data-remove="${task.id}">Sil</button>
            `;
            el.taskList.appendChild(row);
        });

        el.taskList.querySelectorAll("input[type=checkbox]").forEach(chk => {
            chk.addEventListener("change", () => {
                const id = chk.dataset.id;
                const task = state.tasks.find(t => t.id === id);
                if (!task) return;
                task.done = chk.checked;
                save();
                renderTasks();
                renderStats();
            });
        });

        el.taskList.querySelectorAll("button[data-remove]").forEach(btn => {
            btn.addEventListener("click", () => {
                const id = btn.dataset.remove;
                state.tasks = state.tasks.filter(t => t.id !== id);
                save();
                renderTasks();
                renderStats();
            });
        });
    }

    function renderReminders() {
        if (!el.reminderList) return;
        const upcoming = state.events
            .filter(ev => new Date(ev.start) > new Date())
            .sort((a, b) => new Date(a.start) - new Date(b.start))
            .slice(0, 4);

        el.reminderList.innerHTML = upcoming.length
            ? upcoming
                  .map(ev => `<div class="reminder-item"><strong>${ev.title}</strong><div class="small text-muted">${formatDate(ev.start)} · ${formatTime(ev.start, ev.end)}</div></div>`)
                  .join("")
            : `<div class="text-muted">Yakın zamanda etkinlik yok.</div>`;
    }

    function renderStats() {
        if (el.statNext) {
            const next = state.events
                .filter(ev => new Date(ev.start) > new Date())
                .sort((a, b) => new Date(a.start) - new Date(b.start))[0];
            el.statNext.textContent = next ? `${next.title} · ${formatTime(next.start, next.end)}` : "Plan yok";
        }
        if (el.statWeekLoad) {
            const start = startOfWeek(new Date());
            const end = addDays(start, 7);
            const count = state.events.filter(ev => {
                const d = new Date(ev.start);
                return d >= start && d < end;
            }).length;
            el.statWeekLoad.textContent = `${count} etkinlik`;
        }
        if (el.statDone) {
            const done = state.tasks.filter(t => t.done).length;
            el.statDone.textContent = `${done} görev`;
        }
    }

    function checkReminders() {
        const now = new Date();
        state.events.forEach(ev => {
            if (!ev.reminderMinutes) return;
            const start = new Date(ev.start);
            const diff = start - now;
            const windowMs = ev.reminderMinutes * 60 * 1000;
            if (diff <= windowMs && diff > 0) {
                const key = `${ev.id}:${ev.start}`;
                if (notified.has(key)) return;
                notified.add(key);
                alert(`${ev.title} ${ev.reminderMinutes} dk içinde başlayacak.`);
            }
        });
    }

    // Helpers
    function toDateKey(date) {
        const d = typeof date === "string" ? new Date(date) : date;
        const pad = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    function addDays(date, days) {
        const d = new Date(date);
        d.setDate(d.getDate() + days);
        return d;
    }

    function startOfWeek(date) {
        const d = new Date(date);
        const day = (d.getDay() + 6) % 7;
        d.setDate(d.getDate() - day);
        d.setHours(0, 0, 0, 0);
        return d;
    }

    function buildDateTime(date, timeStr) {
        const [h, m] = timeStr.split(":").map(Number);
        const d = new Date(date);
        d.setHours(h ?? 0, m ?? 0, 0, 0);
        return d;
    }

    function formatTime(start, end) {
        const fmt = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" });
        return `${fmt.format(new Date(start))} - ${fmt.format(new Date(end))}`;
    }

    function formatDate(date) {
        const fmt = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", weekday: "short" });
        return fmt.format(new Date(date));
    }

    function mapCategory(key) {
        switch (key) {
            case "work": return "İş";
            case "personal": return "Kişisel";
            case "school": return "Okul";
            case "health": return "Sağlık";
            case "special": return "Özel";
            default: return "Genel";
        }
    }

    function toLocalISO(date) {
        const d = new Date(date);
        const pad = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function syncEndAfterStart() {
        if (!el.startTime || !el.endTime) return;
        const start = el.startTime.value || "09:00";
        const end = el.endTime.value || "10:00";
        if (start >= end) {
            const next = addMinutes(start, 30);
            setSelectValue(el.endTime, next);
        }
    }

    function applyDuration(mins) {
        if (!el.startTime || !el.endTime) return;
        const start = el.startTime.value || "09:00";
        const end = addMinutes(start, mins);
        setSelectValue(el.endTime, end);
    }

    function addMinutes(time, mins) {
        const [h, m] = time.split(":").map(Number);
        const total = h * 60 + m + mins;
        const clamped = Math.min(total, 23 * 60 + 59);
        const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
        const mm = String(clamped % 60).padStart(2, "0");
        return `${hh}:${mm}`;
    }

    function setSelectValue(select, value) {
        if (![...select.options].some(o => o.value === value)) return;
        select.value = value;
    }

    function setSelectedDate(date) {
        state.selectedDate = date;
        renderHeader();
        renderDayPanel();
        renderDayList();
        highlightSelectedDayCell();
    }

    function highlightSelectedDayCell() {
        document.querySelectorAll(".day-cell").forEach(c => c.classList.remove("selected"));
        const key = toDateKey(state.selectedDate);
        const cell = document.querySelector(`.day-cell[data-date="${key}"]`);
        if (cell) cell.classList.add("selected");
    }

    function showContextMenu(ev, dateKey) {
        if (!el.contextMenu) return;
        el.contextMenu.classList.remove("d-none");
        const { pageX, pageY } = ev;
        el.contextMenu.style.left = `${pageX + 4}px`;
        el.contextMenu.style.top = `${pageY + 4}px`;
        el.contextMenu.dataset.date = dateKey;
    }

    function hideContextMenu() {
        if (!el.contextMenu) return;
        el.contextMenu.classList.add("d-none");
    }

    if (document.getElementById("dayContextMenu")) {
        const menu = document.getElementById("dayContextMenu");
        menu.querySelector('[data-action="add-event"]').addEventListener("click", () => {
            const date = menu.dataset.date;
            if (date && el.eventForm) {
                const input = el.eventForm.querySelector('input[name="date"]');
                if (input) input.value = date;
                el.eventForm.querySelector('input[name="title"]')?.focus();
                setSelectedDate(new Date(date));
            }
            hideContextMenu();
        });
        menu.querySelector('[data-action="add-task"]').addEventListener("click", () => {
            const date = menu.dataset.date;
            if (date && el.taskForm) {
                const input = el.taskForm.querySelector('input[name="date"]');
                if (input) input.value = date;
                el.taskForm.querySelector('input[name="title"]')?.focus();
                setSelectedDate(new Date(date));
            }
            hideContextMenu();
        });
    }
})();
