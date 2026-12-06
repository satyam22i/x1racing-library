
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;

const SUPABASE_PUBLISHABLE_KEY =
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const FUNCTION_NAME = "super-responder";

const API_URL = `${SUPABASE_URL}/functions/v1/${FUNCTION_NAME}`;

// DOM elements
const booksContainer = document.getElementById("booksContainer");
const loading = document.getElementById("loading");
const errorBox = document.getElementById("error");
const status = document.getElementById("status");
const refreshBtn = document.getElementById("refreshBtn");

// Check environment variables
if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error(
        "Missing Supabase environment variables. Check your .env file."
    );
}

// Fetch books from Supabase Edge Function
async function fetchBooks() {
    loading.classList.remove("hidden");
    errorBox.classList.add("hidden");
    booksContainer.replaceChildren();

    refreshBtn.disabled = true;
    status.textContent = "Connecting...";

    try {
        const response = await fetch(API_URL, {
            method: "GET",
            headers: {
                "apikey": SUPABASE_PUBLISHABLE_KEY,
                "Content-Type": "application/json"
            }
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message ||
                result.error ||
                `Request failed: HTTP ${response.status}`
            );
        }

        if (!result.success) {
            throw new Error(result.error || "Unable to fetch books");
        }

        if (!Array.isArray(result.data)) {
            throw new Error("Invalid API response format");
        }

        renderBooks(result.data);

        status.textContent = "● Connected";

    } catch (error) {
        console.error("API Error:", error);

        status.textContent = "● Connection failed";
        errorBox.textContent = error.message;
        errorBox.classList.remove("hidden");

    } finally {
        loading.classList.add("hidden");
        refreshBtn.disabled = false;
    }
}

// Render books
function renderBooks(books) {
    booksContainer.replaceChildren();

    if (books.length === 0) {
        booksContainer.textContent = "No books found.";
        return;
    }

    books.forEach((book) => {
        const card = document.createElement("article");
        card.className = "book-card";

        const icon = document.createElement("div");
        icon.className = "book-icon";
        icon.textContent = "📖";

        const title = document.createElement("h3");
        title.textContent = book.title || "Untitled Book";

        const author = document.createElement("p");
        author.className = "author";
        author.textContent = `By ${book.author || "Unknown Author"}`;

        const count = document.createElement("span");
        count.className = "borrow-count";

        const borrowCount = Number(book.borrow_count);

        count.textContent =
            `↗ ${Number.isFinite(borrowCount) ? borrowCount : 0} borrows`;

        card.append(icon, title, author, count);

        booksContainer.appendChild(card);
    });
}

// Refresh button
refreshBtn.addEventListener("click", fetchBooks);

// Initial API call
fetchBooks();
