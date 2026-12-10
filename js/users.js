/* users.js - "My Account" (change password) for everyone, and user management for the owner */

App.pages.account = {
  title: "Account & Users",

  render(el) {
    this.el = el;
    const me = Auth.user;
    const owner = Auth.isOwner();
    const users = Auth.users().slice().sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "owner" ? -1 : 1));

    el.innerHTML = `
      <div class="page-head"><h1>${owner ? "Account &amp; Users" : "My Account"}</h1></div>
      <div class="card">
        <h2>My Account</h2>
        <div class="profile-head">${avatarHTML(me, 88)}<div>
        <p><strong>${esc(me.name)}</strong> <span class="badge ${owner ? "badge-in" : "badge-none"}">${ROLE_LABEL[me.role] || "Staff"}</span></p>
        <p class="muted">Username: ${esc(me.username)}</p>
        <p class="profile-bio">${me.bio ? esc(me.bio) : '<span class="muted">No description yet.</span>'}</p></div></div>
        <div class="btn-row">
          <button class="btn btn-primary" data-act="profile" data-id="${me.id}">Edit Photo &amp; Description</button>
          <button class="btn" data-act="password">Change My Password</button>
          <button class="btn" data-act="logout">Log Out</button>
        </div>
      </div>
      ${owner ? `<div class="card">
        <div class="page-head"><h2>Users</h2><button class="btn btn-primary" data-act="add">+ Add User</button></div>
        <p class="muted"><strong>Staff</strong> can use the POS and record income, customers, suppliers, expenses, loans and stock, and see reports.
          <strong>Cashier</strong> can only use the POS counter (sell, print and reprint receipts). Neither can open
          Settings, Backup &amp; Restore or this page's user list.</p>
        <div class="table-wrap"><table>
          <thead><tr><th>Name</th><th>Username</th><th>Role</th><th></th></tr></thead>
          <tbody>${users.map(u => `<tr>
            <td><div class="user-cell">${avatarHTML(u, 40)}<div><strong>${esc(u.name)}</strong>${u.bio ? `<br><small class="muted">${esc(u.bio)}</small>` : ""}</div></div></td>
            <td>${esc(u.username)}</td>
            <td><span class="badge ${u.role === "owner" ? "badge-in" : "badge-none"}">${ROLE_LABEL[u.role] || "Staff"}</span></td>
            <td class="actions">
              <button class="btn btn-small" data-act="profile" data-id="${u.id}">Edit Profile</button>
              ${u.id !== me.id ? `<button class="btn btn-small" data-act="reset" data-id="${u.id}">Reset Password</button>` : ""}
              ${u.role !== "owner" ? `<button class="btn btn-small btn-danger-outline" data-act="delete" data-id="${u.id}">Delete</button>` : ""}
            </td></tr>`).join("")}</tbody></table></div>
      </div>
      <div class="card">
        <h2>Recovery Key</h2>
        <p class="muted">If you lost your recovery key, you can make a new one. The old key will stop working.</p>
        <button class="btn" data-act="newkey">Make New Recovery Key</button>
      </div>` : ""}`;

    el.addEventListener("click", e => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === "profile") this.editProfile(btn.dataset.id);
      if (act === "password") this.changeOwnPassword();
      if (act === "logout") Auth.logout();
      if (act === "add") this.addUser();
      if (act === "reset") this.resetPassword(btn.dataset.id);
      if (act === "delete") this.deleteUser(btn.dataset.id);
      if (act === "newkey") this.newKey();
    });
  },

  /* Shrinks the chosen picture to a small square JPEG so it fits easily in the saved records. */
  resizePhoto(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) { reject(new Error("Please choose a picture file (JPG or PNG).")); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("The picture could not be read."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("This picture cannot be opened. Try a JPG or PNG."));
        img.onload = () => {
          const SIZE = 200;
          const side = Math.min(img.width, img.height);
          const canvas = document.createElement("canvas");
          canvas.width = SIZE; canvas.height = SIZE;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, SIZE, SIZE);
          ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  },

  /* Photo and description. Everyone can change their own; the owner can change anyone's. */
  editProfile(id) {
    const u = Store.find("users", id);
    if (!u || !(Auth.isOwner() || Auth.user.id === id)) return;
    let photo = isSafePhoto(u.photo) ? u.photo : "";
    const dlg = UI.dialog(`<form novalidate>
      <h3>Photo &amp; Description: ${esc(u.name)}</h3>
      <div class="profile-edit"><div data-preview></div>
        <div class="btn-row">
          <button type="button" class="btn btn-small" data-pick>Choose Photo</button>
          <button type="button" class="btn btn-small btn-danger-outline" data-remove>Remove Photo</button></div>
        <input type="file" accept="image/*" data-file hidden></div>
      <div class="form-stack"><label>Description
        <textarea name="bio" rows="3" maxlength="300" placeholder="e.g. Cashier, morning shift">${esc(u.bio || "")}</textarea></label></div>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions">
        <button type="button" class="btn" data-cancel>Cancel</button>
        <button type="submit" class="btn btn-primary">Save</button></div></form>`);
    const preview = () => { $("[data-preview]", dlg).innerHTML = avatarHTML({ name: u.name, photo }, 96); };
    const error = $(".form-error", dlg);
    const input = $("[data-file]", dlg);
    preview();
    $("[data-pick]", dlg).addEventListener("click", () => input.click());
    $("[data-remove]", dlg).addEventListener("click", () => { photo = ""; preview(); });
    $("[data-cancel]", dlg).addEventListener("click", () => dlg.close());
    input.addEventListener("change", async () => {
      error.hidden = true;
      try { photo = await this.resizePhoto(input.files[0]); preview(); }
      catch (e) { error.textContent = e.message; error.hidden = false; }
      input.value = "";
    });
    $("form", dlg).addEventListener("submit", e => {
      e.preventDefault();
      Store.update("users", id, { photo, bio: $("[name=bio]", dlg).value.trim().slice(0, 300) });
      dlg.close();
      UI.toast("Profile saved successfully.");
      App.drawUserBox();
      App.render();
    });
  },

  async changeOwnPassword() {
    const me = Auth.user;
    const v = await UI.form({
      title: "Change My Password",
      fields: [
        { name: "current", label: "Current Password", type: "password", required: true },
        { name: "password", label: "New Password", type: "password", required: true },
        { name: "password2", label: "Confirm New Password", type: "password", required: true }
      ],
      validate: v => !Auth.checkPassword(me, v.current) ? "The current password is not correct."
        : Auth.passwordProblem(v.password) || (v.password !== v.password2 ? "The two passwords are not the same." : "")
    });
    if (!v) return;
    Auth.setPassword(me, v.password);
    UI.toast("Password changed successfully.");
  },

  async addUser() {
    const v = await UI.form({
      title: "Add User",
      values: { role: "cashier" },
      fields: [
        { name: "name", label: "Full Name", required: true },
        { name: "role", label: "Role", type: "select", required: true,
          options: [["cashier", "Cashier - POS counter only"], ["staff", "Staff - POS, records and reports"]] },
        { name: "username", label: "Username", required: true },
        { name: "password", label: "Password", type: "password", required: true },
        { name: "password2", label: "Confirm Password", type: "password", required: true }
      ],
      validate: v => Auth.usernameProblem(v.username) || Auth.passwordProblem(v.password) ||
        (v.password !== v.password2 ? "The two passwords are not the same." : "")
    });
    if (!v) return;
    Store.add("users", Object.assign({ name: v.name, username: v.username, role: v.role === "cashier" ? "cashier" : "staff" }, Auth.passwordFields(v.password)));
    UI.toast("User saved successfully.");
    App.render();
  },

  async resetPassword(id) {
    const u = Store.find("users", id);
    const v = await UI.form({
      title: "Reset password for " + u.name,
      fields: [
        { name: "password", label: "New Password", type: "password", required: true },
        { name: "password2", label: "Confirm New Password", type: "password", required: true }
      ],
      validate: v => Auth.passwordProblem(v.password) || (v.password !== v.password2 ? "The two passwords are not the same." : "")
    });
    if (!v) return;
    Auth.setPassword(u, v.password);
    UI.toast("Password reset successfully.");
  },

  async deleteUser(id) {
    const u = Store.find("users", id);
    if (!(await UI.confirmDelete("Are you sure you want to delete the user " + u.name + "?"))) return;
    Store.remove("users", id);
    UI.toast("User deleted.");
    App.render();
  },

  async newKey() {
    if (!(await UI.confirm("Make a new recovery key? The old key will stop working.", { okText: "Make New Key" }))) return;
    const key = Auth.setRecoveryKey(Auth.user);
    Store.save();
    await UI.alert("Your new recovery key is:  " + key + "   Write it down and keep it safe. It will not be shown again.", "New Recovery Key");
  }
};
