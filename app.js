
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://wxpjsjbzblqggizzoyrg.supabase.co";
const SUPABASE_KEY = "sb_publishable_kjBse2VPl-vn78kUKCa5UA_qafrFQ3g";

// Replace this URL if your customer website has a different address.
const CUSTOMER_WEBSITE_URL = "https://naija-stay-concierge.lovable.app";

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

let allBookings = [];

// CANCELLATION REASONS
const cancellationReasons = [
  "No room available",
  "Hotel unable to honour the reservation",
  "Requested room category unavailable",
  "Technical or booking error",
  "Other"
];

// LOGIN
const loginForm = document.getElementById("loginForm");

if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const button = document.getElementById("loginButton");
    const message = document.getElementById("loginMessage");

    button.disabled = true;
    button.textContent = "Signing in...";
    message.textContent = "";

    try {
      const email = document.getElementById("email").value.trim();
      const password = document.getElementById("password").value;

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, role")
        .eq("id", data.user.id)
        .single();

      if (
        profileError ||
        !profile ||
        !["admin", "staff"].includes(profile.role)
      ) {
        await supabase.auth.signOut();
        throw new Error("Your account does not have authorized staff access.");
      }

      window.location.href = "dashboard.html";

    } catch (error) {
      message.textContent = error.message;
      button.disabled = false;
      button.textContent = "Sign In";
    }
  });
}

// DASHBOARD
if (document.body.dataset.page === "dashboard") {
  initializeDashboard();
}

async function initializeDashboard() {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;

  if (!user) {
    window.location.href = "index.html";
    return;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .single();

  if (error || !profile || !["admin", "staff"].includes(profile.role)) {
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

  document.getElementById("bookingForm")
    .addEventListener("submit", saveBooking);

  document.getElementById("refreshBookings")
    .addEventListener("click", loadBookings);

  document.getElementById("bookingSearch")
    .addEventListener("input", renderBookings);

  document.getElementById("logoutButton")
    .addEventListener("click", async () => {
      await supabase.auth.signOut();
      window.location.href = "index.html";
    });

  await loadBookings();
}

// SAVE BOOKING
async function saveBooking(e) {
  e.preventDefault();

  const button = document.getElementById("saveBookingButton");
  const message = document.getElementById("formMessage");

  const checkIn = document.getElementById("checkIn").value;
  const checkOut = document.getElementById("checkOut").value;

  if (checkOut <= checkIn) {
    message.textContent = "Check-out must be after check-in.";
    return;
  }

  const booking = {
    customer_name: document.getElementById("customerName").value.trim(),
    customer_phone: document.getElementById("customerPhone").value.trim(),
    hotel_name_manual: document.getElementById("hotelName").value.trim(),
    hotel_address_manual: document.getElementById("hotelAddress").value.trim(),
    room_category_manual: document.getElementById("roomCategory").value.trim(),
    check_in: checkIn,
    check_out: checkOut,
    guests: Number(document.getElementById("guests").value),
    service_charge: 3000,
    status: "pending"
  };

  if (
    !booking.customer_name ||
    !booking.customer_phone ||
    !booking.hotel_name_manual ||
    !booking.hotel_address_manual ||
    !booking.room_category_manual ||
    !booking.guests ||
    booking.guests < 1
  ) {
    message.textContent = "Please complete all required fields.";
    return;
  }

  button.disabled = true;
  button.textContent = "Saving booking...";
  message.textContent = "";

  const { error } = await supabase
    .from("bookings")
    .insert(booking);

  button.disabled = false;
  button.textContent = "Save Booking";

  if (error) {
    message.textContent = "Could not save booking: " + error.message;
    return;
  }

  document.getElementById("bookingForm").reset();
  document.getElementById("guests").value = "1";

  message.textContent = "Booking saved successfully!";
  await loadBookings();
}

// LOAD BOOKINGS
async function loadBookings() {
  const table = document.getElementById("bookingTable");
  const message = document.getElementById("bookingMessage");

  table.innerHTML = '<tr><td colspan="10">Loading bookings...</td></tr>';
  message.textContent = "";

  const { data, error } = await supabase
    .from("bookings")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    table.innerHTML = '<tr><td colspan="10">Unable to load bookings.</td></tr>';
    message.textContent = error.message;
    return;
  }

  const { data: codes, error: codeError } = await supabase
    .from("booking_codes")
    .select("booking_id, confirmation_code");

  if (codeError) {
    message.textContent =
      "Could not load confirmation codes: " + codeError.message;
    return;
  }

  const codeMap = {};

  (codes || []).forEach(item => {
    codeMap[item.booking_id] = item.confirmation_code;
  });

  allBookings = (data || []).map(booking => ({
    ...booking,
    confirmation_code: codeMap[booking.id] || ""
  }));

  document.getElementById("totalBookings").textContent =
    allBookings.length;

  document.getElementById("pendingBookings").textContent =
    allBookings.filter(b => b.status === "pending").length;

  document.getElementById("confirmedBookings").textContent =
    allBookings.filter(b => b.status === "confirmed").length;

  const revenue = allBookings
    .filter(b => b.status === "confirmed")
    .reduce((sum, b) => sum + Number(b.service_charge || 0), 0);

  document.getElementById("revenue").textContent =
    "₦" + revenue.toLocaleString("en-NG");

  renderBookings();
}

// DISPLAY AND SEARCH BOOKINGS
function renderBookings() {
  const table = document.getElementById("bookingTable");

  const search = document.getElementById("bookingSearch")
    .value.trim().toLowerCase();

  const rows = allBookings.filter(b => {
    const searchable = [
      b.customer_name,
      b.customer_phone,
      b.hotel_name_manual,
      b.hotel_address_manual,
      b.room_category_manual,
      b.confirmation_code,
      b.cancellation_reason
    ].join(" ").toLowerCase();

    return searchable.includes(search);
  });

  if (!rows.length) {
    table.innerHTML =
      '<tr><td colspan="10">No matching bookings found.</td></tr>';
    return;
  }

  table.innerHTML = rows.map(b => `
    <tr>
      <td>${escapeHTML(b.customer_name)}</td>
      <td>${escapeHTML(b.customer_phone)}</td>
      <td>${escapeHTML(b.hotel_name_manual || "Not assigned")}</td>
      <td>${escapeHTML(b.room_category_manual || "Not assigned")}</td>
      <td>${escapeHTML(b.check_in)}</td>
      <td>${escapeHTML(b.check_out)}</td>
      <td>${Number(b.guests)}</td>
      <td>₦${Number(b.service_charge).toLocaleString("en-NG")}</td>
      <td>
        <select class="status-select action-select"
          data-id="${escapeHTML(b.id)}"
          data-status="${escapeHTML(b.status)}">
          <option value="pending" ${b.status === "pending" ? "selected" : ""}>Pending</option>
          <option value="processing" ${b.status === "processing" ? "selected" : ""}>Processing</option>
          <option value="confirmed" ${b.status === "confirmed" ? "selected" : ""}>Confirmed</option>
          <option value="cancelled" ${b.status === "cancelled" ? "selected" : ""}>Cancelled</option>
        </select>
      </td>
      <td>
        ${
          b.confirmation_code
            ? `<span class="code-value">${escapeHTML(b.confirmation_code)}</span><br>`
            : "No code<br>"
        }

        ${
          b.status === "cancelled"
            ? `<button class="copy-cancellation-button copy-button"
                 data-id="${escapeHTML(b.id)}">
                 Copy cancellation message
               </button>`
            : b.confirmation_code
              ? `<button class="copy-confirmation-button copy-button"
                   data-id="${escapeHTML(b.id)}">
                   Copy confirmation message
                 </button>`
              : "Not generated"
        }
      </td>
    </tr>
  `).join("");

  table.querySelectorAll(".action-select").forEach(select => {
    select.addEventListener("change", updateBookingStatus);
  });

  table.querySelectorAll(".copy-confirmation-button").forEach(button => {
    button.addEventListener("click", async () => {
      const booking = allBookings.find(b => b.id === button.dataset.id);
      if (!booking) return;

      await copyMessage(
        createCustomerMessage(booking),
        "Confirmation message copied. Paste it into WhatsApp."
      );
    });
  });

  table.querySelectorAll(".copy-cancellation-button").forEach(button => {
    button.addEventListener("click", async () => {
      const booking = allBookings.find(b => b.id === button.dataset.id);
      if (!booking) return;

      await copyMessage(
        createCancellationMessage(booking),
        "Cancellation message copied. Paste it into WhatsApp."
      );
    });
  });
}

// COPY MESSAGE
async function copyMessage(message, successText) {
  const statusMessage = document.getElementById("bookingMessage");

  try {
    await navigator.clipboard.writeText(message);
    statusMessage.textContent = successText;
  } catch {
    statusMessage.textContent =
      "Copy failed. Please try again using a secure HTTPS page.";
  }
}

// CUSTOMER WHATSAPP CONFIRMATION MESSAGE
function createCustomerMessage(booking) {
  return `Hello ${booking.customer_name},

Your Bookiesafe reservation is confirmed!

HOTEL DETAILS
Hotel Name: ${booking.hotel_name_manual}
Hotel Address: ${booking.hotel_address_manual}
Room Category: ${booking.room_category_manual}

BOOKING DETAILS
Check-in: ${booking.check_in}
Check-out: ${booking.check_out}
Number of Guests: ${booking.guests}

BOOKING CONFIRMATION CODE
${booking.confirmation_code}

IMPORTANT PAYMENT NOTICE

Payment for your accommodation will be made directly to the hotel upon arrival (check-in).

You are not required to pay the hotel accommodation fee in advance through Bookiesafe.

Please present your booking confirmation code at the hotel reception.

Thank you for choosing Bookiesafe!`;
}

// CANCELLATION MESSAGE
function createCancellationMessage(booking) {
  return `Hello ${booking.customer_name},

We sincerely apologise, but unfortunately, your reservation at ${booking.hotel_name_manual} cannot be fulfilled.

REASON FOR CANCELLATION:
${booking.cancellation_reason || "We are unable to fulfil this reservation."}

We sincerely regret any inconvenience this may cause.

GOOD NEWS!

You can explore other hotels available on the Bookiesafe platform and choose another hotel that suits your needs.

Visit our website:
${CUSTOMER_WEBSITE_URL}

Browse the available hotels and room categories, then submit a new booking request.

Our team will be happy to assist you with your next reservation.

Please do not proceed to the hotel using this cancelled booking.

Thank you for choosing Bookiesafe. We appreciate your understanding and look forward to serving you again.

Bookiesafe - Your Stay, Made Easier.`;
}

// ASK FOR CANCELLATION REASON
function getCancellationReason() {
  const options = cancellationReasons
    .map((reason, index) => `${index + 1}. ${reason}`)
    .join("\n");

  const answer = prompt(
    "Why is this booking being cancelled?\n\n" +
    options +
    "\n\nEnter the number of a reason, or type your own explanation:"
  );

  if (answer === null) return null;

  const trimmed = answer.trim();

  if (!trimmed) {
    alert("Please enter a cancellation reason.");
    return getCancellationReason();
  }

  const selectedNumber = Number(trimmed);

  if (
    Number.isInteger(selectedNumber) &&
    selectedNumber >= 1 &&
    selectedNumber <= cancellationReasons.length
  ) {
    const selectedReason = cancellationReasons[selectedNumber - 1];

    if (selectedReason === "Other") {
      const customReason = prompt("Please type the cancellation reason:");

      if (!customReason || !customReason.trim()) {
        alert("Please provide the cancellation reason.");
        return getCancellationReason();
      }

      return customReason.trim();
    }

    return selectedReason;
  }

  return trimmed;
}

// UPDATE BOOKING STATUS
async function updateBookingStatus(e) {
  const select = e.target;
  const id = select.dataset.id;
  const status = select.value;
  const previousStatus = select.dataset.status;
  const message = document.getElementById("bookingMessage");

  if (!status || status === previousStatus) return;

  const booking = allBookings.find(b => b.id === id);

  if (!booking) return;

  let cancellationReason = "";

  if (status === "confirmed") {
    if (!confirm("Has the hotel confirmed this reservation?")) {
      select.value = previousStatus;
      return;
    }
  }

  if (status === "cancelled") {
    cancellationReason = getCancellationReason();

    if (!cancellationReason) {
      select.value = previousStatus;
      return;
    }

    if (!confirm(
      "Are you sure you want to cancel this booking?\n\nReason: " +
      cancellationReason
    )) {
      select.value = previousStatus;
      return;
    }
  }

  select.disabled = true;
  message.textContent = "Updating booking...";

  const updateData = { status };

  if (status === "cancelled") {
    updateData.cancellation_reason = cancellationReason;
  }

  const { error } = await supabase
    .from("bookings")
    .update(updateData)
    .eq("id", id);

  if (error) {
    message.textContent = "Status update failed: " + error.message;
    select.value = previousStatus;
    select.disabled = false;
    return;
  }

  if (status === "confirmed" && !booking.confirmation_code) {
    const result = await createConfirmationCode(id);

    if (result.error) {
      message.textContent =
        "Booking confirmed, but code creation failed: " +
        result.error.message;

      await loadBookings();
      return;
    }
  }

  message.textContent =
    status === "cancelled"
      ? "Booking cancelled. You can now copy the cancellation message."
      : status === "confirmed"
        ? "Reservation confirmed and confirmation code generated."
        : "Booking status updated.";

  await loadBookings();
}

// GENERATE UNIQUE BOOKING CODE
async function createConfirmationCode(bookingId) {
  const { data: existing, error: existingError } = await supabase
    .from("booking_codes")
    .select("confirmation_code")
    .eq("booking_id", bookingId)
    .maybeSingle();

  if (existingError) return { error: existingError };
  if (existing) return { data: existing };

  const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  for (let attempt = 0; attempt < 5; attempt++) {
    const random = new Uint32Array(8);
    crypto.getRandomValues(random);

    const part = Array.from(random)
      .map(n => characters[n % characters.length])
      .join("");

    const code = "BS-" + part;

    const { data, error } = await supabase
      .from("booking_codes")
      .insert({
        booking_id: bookingId,
        confirmation_code: code
      })
      .select()
      .single();

    if (!error) return { data };

    if (error.code !== "23505") {
      return { error };
    }
  }

  return {
    error: { message: "Could not create a unique code. Please try again." }
  };
}

// SAFE HTML DISPLAY
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
  }
  
