
import { createClient } from
  "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL =
  "https://wxpjsjbzblqggizzoyrg.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_kjBse2VPl-vn78kUKCa5UA_qafrFQ3g";

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

// LOGIN PAGE
const loginForm = document.getElementById("loginForm");

if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const button = document.getElementById("loginButton");
    const message = document.getElementById("loginMessage");

    button.disabled = true;
    button.textContent = "Signing in...";
    message.textContent = "";

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    try {
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email,
          password
        });

      if (error) throw error;

      const { data: profile, error: profileError } =
        await supabase
          .from("profiles")
          .select("full_name, role")
          .eq("id", data.user.id)
          .single();

      if (profileError || !profile ||
          !["admin", "staff"].includes(profile.role)) {
        await supabase.auth.signOut();
        throw new Error(
          "Your account does not have authorized staff access."
        );
      }

      window.location.href = "dashboard.html";

    } catch (error) {
      message.textContent = error.message;
      button.disabled = false;
      button.textContent = "Sign In";
    }
  });
}

// DASHBOARD PAGE
if (document.body.dataset.page === "dashboard") {
  initializeDashboard();
}

async function initializeDashboard() {
  const { data: sessionData } =
    await supabase.auth.getSession();

  const user = sessionData.session?.user;

  if (!user) {
    window.location.href = "index.html";
    return;
  }

  const { data: profile, error } =
    await supabase
      .from("profiles")
      .select("full_name, role")
      .eq("id", user.id)
      .single();

  if (error || !profile ||
      !["admin", "staff"].includes(profile.role)) {
    await supabase.auth.signOut();
    window.location.href = "index.html";
    return;
  }

  document.getElementById("userRole").textContent =
    profile.role === "admin" ? "Administrator" : "Staff";

  if (profile.role === "admin") {
    document.getElementById("staffLink").hidden = false;
    document.getElementById("staff").hidden = false;
  }

  await loadBookings();

  document.getElementById("refreshBookings")
    .addEventListener("click", loadBookings);

  document.getElementById("logoutButton")
    .addEventListener("click", async () => {
      await supabase.auth.signOut();
      window.location.href = "index.html";
    });
}

// LOAD BOOKINGS
async function loadBookings() {
  const table = document.getElementById("bookingTable");
  const message = document.getElementById("bookingMessage");

  table.innerHTML =
    '<tr><td colspan="9">Loading reservations...</td></tr>';

  const { data: bookings, error } = await supabase
    .from("bookings")
    .select("*, hotels(name), rooms(category)")
    .order("created_at", { ascending: false });

  if (error) {
    table.innerHTML =
      '<tr><td colspan="9">Unable to load bookings.</td></tr>';
    message.textContent = error.message;
    return;
  }

  const rows = bookings || [];

  document.getElementById("totalBookings").textContent =
    rows.length;

  document.getElementById("pendingBookings").textContent =
    rows.filter(b => b.status === "pending").length;

  document.getElementById("confirmedBookings").textContent =
    rows.filter(b => b.status === "confirmed").length;

  const revenue = rows
    .filter(b => b.status === "confirmed")
    .reduce((sum, b) => sum + Number(b.service_charge || 0), 0);

  document.getElementById("revenue").textContent =
    "₦" + revenue.toLocaleString("en-NG");

  if (!rows.length) {
    table.innerHTML =
      '<tr><td colspan="9">No booking requests yet.</td></tr>';
    return;
  }

  table.innerHTML = rows.map(b => `
    <tr>
      <td>${escapeHTML(b.customer_name)}</td>
      <td>${escapeHTML(b.hotels?.name || "Not assigned")}</td>
      <td>${escapeHTML(b.rooms?.category || "Not assigned")}</td>
      <td>${escapeHTML(b.check_in)}</td>
      <td>${escapeHTML(b.check_out)}</td>
      <td>${Number(b.guests)}</td>
      <td>₦${Number(b.service_charge).toLocaleString("en-NG")}</td>
      <td>
        <span class="status ${b.status}">
          ${escapeHTML(b.status)}
        </span>
      </td>
      <td>
        <select class="action-select"
          data-id="${b.id}"
          data-status="${b.status}">
          <option value="">Change status</option>
          <option value="pending">Pending</option>
          <option value="processing">Processing</option>
          <option value="confirmed">Confirmed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </td>
    </tr>
  `).join("");

  table.querySelectorAll(".action-select").forEach(select => {
    select.addEventListener("change", async () => {
      const id = select.dataset.id;
      const status = select.value;
      const previousStatus = select.dataset.status;

      if (!status || status === previousStatus) return;

      select.disabled = true;

      const { error } = await supabase
        .from("bookings")
        .update({ status })
        .eq("id", id);

      if (error) {
        message.textContent = "Update failed: " + error.message;
        select.value = "";
        select.disabled = false;
        return;
      }

      message.textContent = "Booking status updated.";
      await loadBookings();
    });
  });
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}
