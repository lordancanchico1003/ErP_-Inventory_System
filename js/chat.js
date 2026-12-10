/* chat.js - Team Chat: one group chat for each role.

   Rooms:  Everyone (all roles) | Staff Group (staff + owner) | Cashier Group (cashiers + owner)
   The owner can read and write in every room.

   Messages are saved with all the other records (so they are in the backup too).
   Please note: this program works without internet and keeps everything in one browser, so the chat
   is shared between the people who log in on THIS computer (for example at shift change).
   It cannot send messages between different computers. */

const CHAT_ROOMS = [
  { id: "all",     name: "Everyone",       roles: ["owner", "staff", "cashier"], note: "The whole team" },
  { id: "staff",   name: "Staff Group",    roles: ["owner", "staff"],            note: "Staff and the owner" },
  { id: "cashier", name: "Cashier Group",  roles: ["owner", "cashier"],          note: "Cashiers and the owner" }
];
const CHAT_KEEP = 300; // newest messages kept in each room

App.pages.chat = {
  title: "Team Chat",
  room: null,

  rooms() {
    return CHAT_ROOMS.filter(r => r.roles.includes(Auth.user.role));
  },

  unreadIn(room) {
    const me = Auth.user;
    const seen = Number(me.chatRead && me.chatRead[room]) || 0;
    return Store.list("messages").filter(m => m.room === room && m.userId !== me.id && m.created > seen).length;
  },

  unread() {
    return this.rooms().reduce((n, r) => n + this.unreadIn(r.id), 0);
  },

  render(el) {
    this.el = el;
    const rooms = this.rooms();
    if (!rooms.some(r => r.id === this.room)) this.room = rooms[0].id;
    el.innerHTML = `
      <div class="page-head"><h1>Team Chat</h1></div>
      <div class="card">
        <div class="chat-tabs" data-tabs></div>
        <p class="muted" data-note></p>
        <div class="chat-box" data-box></div>
        <form class="chat-form" data-form novalidate>
          <textarea name="text" rows="2" maxlength="500" placeholder="Type a message. Press Enter to send." aria-label="Message"></textarea>
          <button type="submit" class="btn btn-primary">Send</button>
        </form>
        <p class="muted chat-help">Messages are saved on this computer and are seen by the people who log in here. They are not sent to other computers.</p>
      </div>`;
    const form = $("[data-form]", el);
    const box = $("[data-box]", el);
    $("[data-tabs]", el).addEventListener("click", e => {
      const b = e.target.closest("[data-room]");
      if (b) { this.room = b.dataset.room; this.draw(); }
    });
    form.addEventListener("submit", e => { e.preventDefault(); this.send(); });
    form.elements.text.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); this.send(); }
    });
    box.addEventListener("click", e => {
      const b = e.target.closest("[data-del]");
      if (b) this.remove(b.dataset.del);
    });
    this.draw();
    form.elements.text.focus();
  },

  draw() {
    const el = this.el;
    const me = Auth.user;
    const rooms = this.rooms();
    const room = rooms.find(r => r.id === this.room);

    const list = Store.list("messages").filter(m => m.room === room.id).sort((a, b) => a.created - b.created).slice(-CHAT_KEEP);
    const seenBefore = Number(me.chatRead && me.chatRead[room.id]) || 0;
    const newest = list.length ? list[list.length - 1].created : 0;

    let lastDate = "";
    let html = "";
    list.forEach(m => {
      if (m.date !== lastDate) { html += `<div class="chat-day">${fmtDate(m.date)}</div>`; lastDate = m.date; }
      const author = Store.find("users", m.userId);
      const mine = m.userId === me.id;
      const canDelete = mine || Auth.isOwner();
      html += `<div class="chat-msg${mine ? " mine" : ""}${m.created > seenBefore && !mine ? " fresh" : ""}">
        ${avatarHTML(author || { name: m.name }, 36)}
        <div class="chat-body">
          <div class="chat-meta"><strong>${esc(author ? author.name : m.name)}</strong>
            <span class="badge badge-none">${esc(ROLE_LABEL[author ? author.role : m.role] || "")}</span>
            <small class="muted">${esc(m.time)}</small>
            ${canDelete ? `<button type="button" class="btn-link" data-del="${m.id}">Delete</button>` : ""}</div>
          <div class="chat-text">${esc(m.text)}</div></div></div>`;
    });
    const box = $("[data-box]", el);
    box.innerHTML = html || `<p class="empty">No messages yet. Say hello!</p>`;
    box.scrollTop = box.scrollHeight;

    // Mark this room as read
    if (newest > seenBefore) {
      me.chatRead = Object.assign({}, me.chatRead, { [room.id]: newest });
      Store.save();
    }
    $("[data-tabs]", el).innerHTML = rooms.map(r => {
      const n = this.unreadIn(r.id);
      return `<button type="button" class="chat-tab${r.id === room.id ? " active" : ""}" data-room="${r.id}">${esc(r.name)}${n ? ` <span class="nav-badge">${n}</span>` : ""}</button>`;
    }).join("");
    $("[data-note]", el).textContent = room.name + ": " + room.note + ".";
    App.updateChatBadge();
  },

  send() {
    const form = $("[data-form]", this.el);
    const text = form.elements.text.value.trim().slice(0, 500);
    if (!text) return;
    const me = Auth.user;
    if (!this.rooms().some(r => r.id === this.room)) return;
    Store.add("messages", { room: this.room, userId: me.id, name: me.name, role: me.role, text,
      date: todayISO(), time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
    // keep the room from growing forever
    const inRoom = Store.list("messages").filter(m => m.room === this.room).sort((a, b) => a.created - b.created);
    inRoom.slice(0, Math.max(0, inRoom.length - CHAT_KEEP)).forEach(m => Store.remove("messages", m.id));
    form.elements.text.value = "";
    this.draw();
    form.elements.text.focus();
  },

  async remove(id) {
    const m = Store.find("messages", id);
    if (!m || !(m.userId === Auth.user.id || Auth.isOwner())) return;
    if (!(await UI.confirmDelete("Delete this message?"))) return;
    Store.remove("messages", id);
    this.draw();
  }
};
