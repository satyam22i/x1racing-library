
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const FUNCTION_NAME = "super-responder";

const HEADERS = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json"
};

const API_URL = `${SUPABASE_URL}/functions/v1/${FUNCTION_NAME}`;

// Fixed: borrow_count removed because it is not a books column
const BOOKS_URL = `${SUPABASE_URL}/rest/v1/books?select=id,title,author,isbn,published_year,copies_total`;

const popularContainer = document.getElementById("popularContainer");
const allBooksContainer = document.getElementById("allBooksContainer");
const popularLoading = document.getElementById("popularLoading");
const allLoading = document.getElementById("allLoading");
const popularError = document.getElementById("popularError");
const allError = document.getElementById("allError");
const status = document.getElementById("status");
const refreshBtn = document.getElementById("refreshBtn");

if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Supabase configuration missing. Check your .env file.");
}

// Fetch all books
async function fetchAllBooks() {
    allError.classList.add("hidden");
    allLoading.classList.remove("hidden");
    allBooksContainer.replaceChildren();

    try {
        const response = await fetch(BOOKS_URL, {
            headers: HEADERS
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || result.details || result.hint ||
                `Books API failed: ${response.status}`
            );
        }

        if (!Array.isArray(result)) {
            throw new Error("Invalid books response");
        }

        renderBooks(result, allBooksContainer, false);

    } catch (error) {
        console.error("All Books Error:", error);
        allError.textContent = error.message;
        allError.classList.remove("hidden");

    } finally {
        allLoading.classList.add("hidden");
    }
}

// Fetch popular books
async function fetchPopularBooks() {
    popularError.classList.add("hidden");
    popularLoading.classList.remove("hidden");
    popularContainer.replaceChildren();

    try {
        const response = await fetch(API_URL, {
            method: "GET",
            headers: HEADERS
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || `HTTP ${response.status}`);
        }

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error(result.error || "Invalid function response");
        }

        renderBooks(result.data.slice(0, 3), popularContainer, true);

    } catch (error) {
        console.error("Popular Books Error:", error);
        popularError.textContent = error.message;
        popularError.classList.remove("hidden");

    } finally {
        popularLoading.classList.add("hidden");
    }
}

// Render book cards
function renderBooks(books, container, showBorrows = false) {
    container.replaceChildren();

    if (books.length === 0) {
        container.textContent = "No books found.";
        return;
    }

    books.forEach(book => {
        const card = document.createElement("article");
        card.className = "book-card";

        const icon = document.createElement("div");
        icon.className = "book-icon";
        icon.textContent = "📖";

        const title = document.createElement("h3");
        title.textContent = book.title || "Untitled";

        const author = document.createElement("p");
        author.className = "author";
        author.textContent = `By ${book.author || "Unknown Author"}`;

        card.append(icon, title, author);

        if (book.published_year !== undefined) {
            const year = document.createElement("p");
            year.textContent = `Published: ${book.published_year ?? "N/A"}`;
            card.appendChild(year);
        }

        if (book.copies_total !== undefined) {
            const copies = document.createElement("p");
            copies.textContent = `Total Copies: ${book.copies_total ?? "N/A"}`;
            card.appendChild(copies);
        }

        if (showBorrows) {
            const borrows = document.createElement("span");
            borrows.className = "borrow-count";
            borrows.textContent = `${Number(book.borrow_count) || 0} borrows`;
            card.appendChild(borrows);
        }

        container.appendChild(card);
    });
}

// Load dashboard
async function loadDashboard() {
    refreshBtn.disabled = true;
    status.textContent = "Connecting...";

    const results = await Promise.allSettled([
        fetchAllBooks(),
        fetchPopularBooks()
    ]);

    const failed = results.some(result => result.status === "rejected");

    status.textContent = failed
        ? "● Connection issue"
        : "● Connected";

    refreshBtn.disabled = false;
}

refreshBtn.addEventListener("click", loadDashboard);

// Initial load
loadDashboard();
