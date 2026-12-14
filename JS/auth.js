const USER_KEY = "pureAcademyUser";
const SESSION_KEY = "pureAcademySession";
const COURSES_KEY = "pureAcademyCourses";
const CART_KEY = "pureAcademyCart";
const COURSE_CATALOG = {
    "digital-marketing": {
        title: "AI Powered Digital Marketing Mastery",
        price: "BDT 23,000",
        category: "Live",
        page: "course-digital-marketing.html",
        classPage: "Course-Lessons/digital-marketing-lesson-01.html",
        image: "../Images/Courses/course-digital-marketing.jpg"
    },
    "digital-marketing-spoken": {
        title: "AI Powered Digital Marketing Mastery with Spoken English Combo",
        price: "BDT 29,000",
        category: "Bundle",
        page: "course-digital-marketing-spoken.html",
        classPage: "Course-Lessons/digital-marketing-spoken-lesson-01.html",
        image: "../Images/Courses/course-digital-marketing-spoken.jpg"
    },
    "graphic-design": {
        title: "All in One Graphic Design",
        price: "BDT 28,500",
        category: "Popular",
        page: "course-graphic-design.html",
        classPage: "Course-Lessons/graphic-design-lesson-01.html",
        image: "../Images/Courses/course-graphic-design.jpg"
    },
    "web-development": {
        title: "Web Design & Development",
        price: "BDT 24,000",
        category: "Practical",
        page: "course-web-development.html",
        classPage: "Course-Lessons/web-development-lesson-01.html",
        image: "../Images/Courses/course-web-development.jpg"
    },
    "ai-n8n": {
        title: "AI Automation Engineering with n8n",
        price: "BDT 23,500",
        category: "Live",
        page: "course-ai-n8n.html",
        classPage: "Course-Lessons/ai-n8n-lesson-01.html",
        image: "../Images/Courses/course-ai-automation.jpg"
    }
};

async function requestApi(path, options = {}) {
    let response;
    try {
        response = await fetch(path, {
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", ...(options.headers || {}) },
            ...options
        });
    } catch (error) {
        if (error instanceof TypeError) {
            throw new Error("সার্ভার সংযোগ পাওয়া যায়নি। server.ps1 চালু রেখে পেজটি তার URL থেকে খুলুন; file:// বা VS Code Live Server ব্যবহার করবেন না।");
        }
        throw error;
    }
    const result = response.status === 204 ? {} : await response.json();
    if (!response.ok) {
        const error = new Error(result.error || "অনুরোধ সম্পন্ন করা যায়নি।");
        error.status = response.status;
        throw error;
    }
    return result;
}

function saveAuthenticatedUser(user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    localStorage.setItem(SESSION_KEY, "logged-in");
}

function clearAuthenticatedUser(preserveProfile = false) {
    if (!preserveProfile) localStorage.removeItem(USER_KEY);
    localStorage.removeItem(SESSION_KEY);
}

let presenceTimer = null;

function startPresenceHeartbeat() {
    if (presenceTimer) return;
    presenceTimer = window.setInterval(async () => {
        try {
            const result = await requestApi("/api/me", { method: "GET", headers: {} });
            saveAuthenticatedUser(result.user);
        } catch (error) {
            if (error.status === 401) {
                clearAuthenticatedUser(true);
                window.clearInterval(presenceTimer);
                presenceTimer = null;
                if (document.body.classList.contains("dashboard-page")) {
                    window.location.href = "login.html";
                }
                return;
            }
            console.error("Could not update online status.", error);
        }
    }, 25000);
}

async function restoreServerSession() {
    try {
        const result = await requestApi("/api/me", { method: "GET", headers: {} });
        saveAuthenticatedUser(result.user);
        startPresenceHeartbeat();
    } catch (error) {
        if (error.status === 401) {
            clearAuthenticatedUser(true);
            return;
        }
        console.error("Could not restore the account session.", error);
    }
}

function getUser() {
    try {
        return JSON.parse(localStorage.getItem(USER_KEY)) || null;
    } catch (error) {
        return null;
    }
}

function getSession() {
    return localStorage.getItem(SESSION_KEY) === "logged-in";
}

function getCartItems() {
    try {
        const cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
        if (!Array.isArray(cart)) return [];
        return [...new Set(cart.filter((courseId) =>
            typeof courseId === "string" &&
            Object.prototype.hasOwnProperty.call(COURSE_CATALOG, courseId)
        ))];
    } catch (error) {
        console.error("Could not read the saved shopping cart.", error);
        return [];
    }
}

function updateCartBadge() {
    const count = getCartItems().length;
    document.querySelectorAll(".nav-cart-link").forEach((link) => {
        const badge = link.querySelector(".nav-cart-count");
        if (badge) badge.textContent = String(count);
        link.setAttribute("aria-label", `Shopping cart, ${count} ${count === 1 ? "course" : "courses"}`);
    });
}

function addCourseToCart(courseId) {
    if (!Object.prototype.hasOwnProperty.call(COURSE_CATALOG, courseId)) {
        console.error(`Cannot add unknown course "${courseId}" to the cart.`);
        return false;
    }

    const cart = getCartItems();
    if (!cart.includes(courseId)) cart.push(courseId);
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    updateCartBadge();
    return true;
}

function completePendingCartAdd() {
    const courseId = sessionStorage.getItem("pendingCartCourse");
    if (!courseId) return false;

    sessionStorage.removeItem("pendingCartCourse");
    return addCourseToCart(courseId);
}

function openGmailCompose(recipient, subject, body, senderEmail = "") {
    const parameters = new URLSearchParams({
        view: "cm",
        fs: "1",
        to: recipient,
        su: subject,
        body
    });
    if (senderEmail) parameters.set("authuser", senderEmail);
    return window.open(`https://mail.google.com/mail/?${parameters.toString()}`, "_blank", "noopener,noreferrer");
}

function setupSocialIcons() {
    const icons = {
        Facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h1.7V1.4A22 22 0 0 0 15.2 1C12.7 1 11 2.5 11 5.3V9H8v4h3v8z"/></svg>',
        YouTube: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="5"/><path d="m10 9 5 3-5 3z"/></svg>',
        LinkedIn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9v10M5 5v.1M10 19v-6a4 4 0 0 1 8 0v6M10 9v10"/></svg>',
        Instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/></svg>'
    };

    document.querySelectorAll(".social-link, .page-footer__socials a, .footer-socials a").forEach((link) => {
        const label = link.getAttribute("aria-label");
        if (label === "Facebook") link.href = "https://www.facebook.com/pureacademy.xyz";
        if (link.querySelector("svg")) return;
        if (icons[label]) link.innerHTML = icons[label];
    });
}

function setupContactForm() {
    const form = document.querySelector("#message");
    if (!form) return;

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }

        const data = new FormData(form);
        const name = String(data.get("name") || "").trim();
        const senderEmail = String(data.get("email") || "").trim();
        const subject = String(data.get("subject") || "").trim();
        const message = String(data.get("message") || "").trim();
        const emailBody = [
            "New Contact Message - PURE ACADEMY",
            "",
            `Name: ${name}`,
            `Email: ${senderEmail}`,
            `Subject: ${subject}`,
            "",
            "Message:",
            message
        ].join("\n");

        openGmailCompose(
            "pureacademy0@gmail.com",
            `PURE ACADEMY Contact: ${subject}`,
            emailBody,
            senderEmail
        );
        showAuthMessage(form, "Gmail compose খুলেছে। Send করলে message আপনার Gmail inbox-এ যাবে।", false);
    });
}

function getEnrolledCourses() {
    try {
        return JSON.parse(localStorage.getItem(COURSES_KEY)) || [];
    } catch (error) {
        return [];
    }
}

function setupCourseEnrollment() {
    if (!document.body.dataset.courseId) return;
    const courseId = document.body.dataset.courseId;
    const course = COURSE_CATALOG[courseId];
    if (!course) return;

    const modal = document.createElement("div");
    modal.className = "enrollment-modal";
    modal.id = "enrollment-modal";
    modal.hidden = true;
    modal.innerHTML = `
        <div class="enrollment-dialog" role="dialog" aria-modal="true" aria-labelledby="enrollment-title">
            <div class="enrollment-head">
                <div><h2 id="enrollment-title">Enroll in Course</h2><p>${course.title}</p></div>
                <button class="enrollment-close" type="button" aria-label="Close">×</button>
            </div>
            <div class="enrollment-progress"><span class="active"></span><span></span><span></span></div>
            <div class="enrollment-steps"><span class="active">Your Info</span><span>Payment Method</span><span>Confirm Payment</span></div>
            <section class="enrollment-step active" data-step="1">
                <form class="enrollment-form" id="enrollment-info-form">
                    <label>Full Name<input id="enrollment-name" name="name" type="text" placeholder="Your full name" required></label>
                    <label>Mobile Number<input id="enrollment-phone" name="phone" type="tel" placeholder="01XXXXXXXXX" required></label>
                    <label>Email (optional)<input id="enrollment-email" name="email" type="email" placeholder="you@example.com"></label>
                    <p class="enrollment-error" data-info-error></p>
                    <button class="enrollment-primary" type="submit">Next</button>
                </form>
            </section>
            <section class="enrollment-step" data-step="2">
                <div class="payment-method-grid">
                    <button class="payment-method selected" type="button" data-method="bKash">bKash</button>
                    <button class="payment-method" type="button" data-method="Nagad">Nagad</button>
                    <button class="payment-method" type="button" data-method="Rocket">Rocket</button>
                    <button class="payment-method" type="button" data-method="Bangla QR">Bangla QR</button>
                </div>
                <button class="enrollment-back" type="button" data-back="1">← Back</button>
                <button class="enrollment-primary" type="button" data-next-payment>Next</button>
            </section>
            <section class="enrollment-step" data-step="3">
                <form class="enrollment-form" id="enrollment-payment-form">
                    <div class="payment-number-box">
                        <p>Please Send Money <strong>${course.price}</strong> with <span id="selected-payment-method">bKash</span> to this number:</p>
                        <div class="payment-number-row"><strong id="payment-number">01406366264</strong><button class="copy-payment-number" type="button">Copy</button></div>
                    </div>
                    <label>Transaction ID<input id="enrollment-transaction" name="transaction" type="text" placeholder="E.G. 9C7A6B5D4E" minlength="6" maxlength="32" required></label>
                    <p class="enrollment-error" data-payment-error></p>
                    <button class="enrollment-primary" type="submit">Submit Payment</button>
                    <button class="enrollment-back" type="button" data-back="2">← Back</button>
                </form>
            </section>
        </div>
    `;
    document.body.appendChild(modal);

    let selectedMethod = "bKash";

    function setStep(step) {
        modal.querySelectorAll(".enrollment-step").forEach((panel) => {
            panel.classList.toggle("active", Number(panel.dataset.step) === step);
        });
        modal.querySelectorAll(".enrollment-progress span").forEach((bar, index) => {
            bar.classList.toggle("active", index < step);
        });
        modal.querySelectorAll(".enrollment-steps span").forEach((label, index) => {
            label.classList.toggle("active", index + 1 === step);
        });
    }

    function openEnrollment() {
        if (!getSession()) {
            sessionStorage.setItem("pendingCourse", courseId);
            window.location.href = "login.html";
            return;
        }
        let user = getUser();
        if (user) {
            modal.querySelector("#enrollment-name").value = user.name || "";
            modal.querySelector("#enrollment-phone").value = user.phone || "";
            modal.querySelector("#enrollment-email").value = user.email || "";
        }
        setStep(1);
        modal.hidden = false;
    }

    document.querySelectorAll(".enroll-course").forEach((button) => {
        button.addEventListener("click", (event) => {
            event.preventDefault();
            openEnrollment();
        });
    });

    modal.querySelector(".enrollment-close").addEventListener("click", () => { modal.hidden = true; });
    modal.addEventListener("click", (event) => {
        if (event.target === modal) modal.hidden = true;
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") modal.hidden = true;
    });

    modal.querySelectorAll(".payment-method").forEach((button) => {
        button.addEventListener("click", () => {
            selectedMethod = button.dataset.method;
            modal.querySelectorAll(".payment-method").forEach((item) => item.classList.remove("selected"));
            button.classList.add("selected");
            modal.querySelector("#selected-payment-method").textContent = selectedMethod;
        });
    });

    modal.querySelector("#enrollment-info-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const name = modal.querySelector("#enrollment-name").value.trim();
        const phone = modal.querySelector("#enrollment-phone").value.trim();
        const error = modal.querySelector("[data-info-error]");
        if (name.length < 2 || phone.replace(/\D/g, "").length < 10) {
            error.textContent = "সঠিক নাম এবং মোবাইল নম্বর দিন।";
            return;
        }
        error.textContent = "";
        setStep(2);
    });

    modal.querySelector("[data-next-payment]").addEventListener("click", () => setStep(3));
    modal.querySelectorAll("[data-back]").forEach((button) => {
        button.addEventListener("click", () => setStep(Number(button.dataset.back)));
    });

    modal.querySelector(".copy-payment-number").addEventListener("click", async (event) => {
        try {
            await navigator.clipboard.writeText("01406366264");
            event.currentTarget.textContent = "Copied";
            setTimeout(() => { event.currentTarget.textContent = "Copy"; }, 1200);
        } catch (error) {
            event.currentTarget.textContent = "Copy failed";
        }
    });

    modal.querySelector("#enrollment-payment-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        const transaction = modal.querySelector("#enrollment-transaction").value.trim().toUpperCase();
        const error = modal.querySelector("[data-payment-error]");
        const submitButton = modal.querySelector("button[type=submit]");
        if (!/^[A-Z0-9]{6,32}$/.test(transaction)) {
            error.textContent = "সঠিক Transaction ID দিন (কমপক্ষে ৬ অক্ষর)।";
            return;
        }

        submitButton.disabled = true;
        error.textContent = "";
        try {
            await requestApi("/api/me/enrollments", {
                method: "POST",
                body: JSON.stringify({ courseId, transactionId: transaction, paymentMethod: selectedMethod })
            });
            const courses = getEnrolledCourses();
            if (!courses.includes(courseId)) courses.push(courseId);
            localStorage.setItem(COURSES_KEY, JSON.stringify(courses));
            sessionStorage.removeItem("pendingCourse");

            modal.innerHTML = `
                <div class="enrollment-success">
                    <strong>Payment Submitted — Pending Verification</strong>
                    <p>Transaction ID: ${transaction}</p>
                    <p>Admin payment যাচাই না করা পর্যন্ত এই course-এর class বন্ধ থাকবে।</p>
                    <button class="enrollment-primary" type="button" id="go-to-my-courses">Go to My Courses</button>
                </div>
            `;
            modal.querySelector("#go-to-my-courses").addEventListener("click", () => {
                window.location.href = "my-courses.html";
            });
        } catch (submitError) {
            error.textContent = submitError.message;
            submitButton.disabled = false;
        }
    });

    if (sessionStorage.getItem("pendingCourse") === courseId && getSession()) {
        sessionStorage.removeItem("pendingCourse");
        openEnrollment();
    }
}

async function setupCourseLessonVideo() {
    const match = window.location.pathname.match(/\/Course-Lessons\/(ai-n8n|digital-marketing-spoken|digital-marketing|graphic-design|web-development)-lesson-(\d{2})\.html$/i);
    if (!match) return;
    const courseId = match[1].toLowerCase();
    const lessonNumber = Number(match[2]);
    try {
        const result = await requestApi(`/api/me/course-videos/${courseId}`, { method: "GET", headers: {} });
        const lessonContent = document.querySelector("#lesson-content");
        if (lessonContent) lessonContent.hidden = false;
        const lessons = result.lessons || [];
        const lessonLinks = document.querySelectorAll(".lesson-link");
        for (const savedLesson of lessons) {
            const number = Number(savedLesson.number);
            if (!savedLesson.title) continue;
            const link = lessonLinks[number - 1];
            if (link) {
                const label = link.querySelector("span:last-child");
                if (label) label.textContent = savedLesson.title;
                link.setAttribute("aria-label", `Lesson ${number}: ${savedLesson.title}`);
            }
        }
        const lesson = lessons.find((item) => Number(item.number) === lessonNumber);
        if (!lesson) return;
        if (lesson.title) {
            const heading = document.querySelector(".lesson-info h2");
            const pageHeading = document.querySelector(".lesson-heading h1");
            if (heading) heading.textContent = lesson.title;
            if (pageHeading) pageHeading.textContent = lesson.title;
            const lessonDescription = document.querySelector(".lesson-info p");
            if (lessonDescription) lessonDescription.textContent = "আপনার course-এর এই lesson-এর ভিডিও এখন নিচের player থেকে দেখা যাবে।";
            document.title = `${lesson.title} | PURE ACADEMY`;
        }
        if (lesson.url) {
            const video = document.querySelector(".video-frame video");
            if (!video) return;
            const cacheKey = Date.now();
            const url = lesson.url.includes("?")
                ? `${lesson.url}&v=${cacheKey}`
                : `${lesson.url}?v=${cacheKey}`;
            let source = video.querySelector("source");
            if (!source) {
                source = document.createElement("source");
                video.append(source);
            }
            const extension = new URL(lesson.url, window.location.href).pathname.split(".").pop().toLowerCase();
            const mimeTypes = {
                mp4: "video/mp4",
                webm: "video/webm",
                ogv: "video/ogg",
                mov: "video/quicktime"
            };
            if (mimeTypes[extension]) source.type = mimeTypes[extension];
            video.removeAttribute("src");
            source.src = url;
            video.load();
        }
    } catch (error) {
        if (error.status === 401) {
            window.location.href = "../login.html";
            return;
        }
        if (error.status === 403) {
            window.location.href = "../my-courses.html";
            return;
        }
        console.error("Could not load the course video.", error);
    }
}

async function setupMyCourses() {
    const grid = document.querySelector("#my-course-grid");
    if (!grid) return;

    if (!getSession()) {
        window.location.href = "login.html";
        return;
    }

    let enrollments;
    try {
        const result = await requestApi("/api/me/enrollments", { method: "GET", headers: {} });
        enrollments = result.enrollments;
    } catch (error) {
        if (error.status === 401) {
            window.location.href = "login.html";
            return;
        }
        grid.textContent = error.message;
        return;
    }

    const latestEnrollmentByCourse = new Map();
    for (const enrollment of enrollments) {
        if (Object.prototype.hasOwnProperty.call(COURSE_CATALOG, enrollment.courseId)) {
            latestEnrollmentByCourse.set(enrollment.courseId, enrollment);
        }
    }
    const enrolledCourses = [...latestEnrollmentByCourse.values()];
    localStorage.setItem(COURSES_KEY, JSON.stringify(enrolledCourses.map((enrollment) => enrollment.courseId)));
    if (!enrolledCourses.length) {
        grid.innerHTML = `
            <div class="my-courses-empty">
                <strong>এখনো কোনো course payment জমা নেই</strong>
                <p>Course page থেকে Enroll Now করে payment ও Transaction ID জমা দিন।</p>
                <a href="courses.html">Browse Courses</a>
            </div>
        `;
        return;
    }

    grid.replaceChildren();
    for (const enrollment of enrolledCourses) {
        const course = COURSE_CATALOG[enrollment.courseId];
        const card = document.createElement("article");
        card.className = "my-course-card";
        const art = document.createElement("div");
        art.className = "my-course-art";
        const image = document.createElement("img");
        image.className = "my-course-art__image";
        image.src = course.image;
        image.alt = course.title;
        image.loading = "lazy";
        image.decoding = "async";
        art.append(image);

        const body = document.createElement("div");
        body.className = "my-course-body";
        const category = document.createElement("span");
        category.className = "my-course-category";
        category.textContent = course.category;
        const title = document.createElement("h2");
        title.textContent = course.title;
        const price = document.createElement("strong");
        price.className = "my-course-price";
        price.textContent = course.price;
        const details = document.createElement("a");
        details.href = course.page;
        details.textContent = enrollment.status === "cancelled" ? "Submit New Payment" : "Course Details";
        body.append(category, title, price, details);

        const status = document.createElement("p");
        const cancelled = enrollment.status === "cancelled";
        status.className = `enrollment-status ${enrollment.status === "approved" ? "enrollment-status--approved" : cancelled ? "enrollment-status--cancelled" : "enrollment-status--pending"}`;
        status.textContent = enrollment.status === "approved"
            ? "Payment approved"
            : `${cancelled ? "Payment cancelled" : "Payment pending"} — Transaction ID: ${enrollment.transactionId}`;
        body.append(status);
        if (enrollment.status === "approved") {
            const startClass = document.createElement("a");
            startClass.className = "start-class-link";
            startClass.href = course.classPage;
            startClass.textContent = "Start Class";
            body.append(startClass);
        } else {
            const pendingNote = document.createElement("p");
            pendingNote.className = "enrollment-pending-note";
            pendingNote.textContent = cancelled
                ? "এই payment বাতিল হয়েছে। Course page থেকে নতুন Transaction ID জমা দিন।"
                : "Admin payment যাচাই করলে class access চালু হবে।";
            body.append(pendingNote);
        }
        card.append(art, body);
        grid.append(card);
    }
}

function setupAddToCart() {
    document.querySelectorAll(".add-to-cart").forEach((button) => {
        button.addEventListener("click", (event) => {
            event.preventDefault();
            const courseId = button.dataset.courseId;
            if (!Object.prototype.hasOwnProperty.call(COURSE_CATALOG, courseId)) {
                console.error(`Cannot add unknown course "${courseId}" to the cart.`);
                return;
            }

            if (!getSession() || !getUser()) {
                sessionStorage.setItem("pendingCartCourse", courseId);
                window.location.href = "login.html";
                return;
            }

            if (addCourseToCart(courseId)) window.location.href = "cart.html";
        });
    });
}

function setupCartPage() {
    const container = document.querySelector("#cart-content");
    if (!container) return;

    const renderCart = () => {
        if (!getSession() || !getUser()) {
            container.innerHTML = `
                <div class="cart-empty">
                    <h2>লগইন করে আপনার Cart দেখুন</h2>
                    <p>আপনার course cart-এ রাখতে বা দেখতে আগে লগইন করুন।</p>
                    <a class="page-button" href="login.html">Login</a>
                </div>
            `;
            return;
        }

        const courses = getCartItems().map((courseId) => ({
            ...COURSE_CATALOG[courseId],
            id: courseId
        }));

        if (!courses.length) {
            container.innerHTML = `
                <div class="cart-empty">
                    <h2>আপনার Cart এখনো খালি</h2>
                    <p>পছন্দের course-এ Add to Cart চাপলে সেটি এখানে দেখা যাবে।</p>
                    <a class="page-button" href="courses.html">Browse courses</a>
                </div>
            `;
            return;
        }

        const total = courses.reduce((sum, course) =>
            sum + Number(course.price.replace(/[^\d]/g, "")), 0
        );
        container.innerHTML = `
            <div class="cart-layout">
                <div class="cart-items">
                    ${courses.map((course) => `
                        <article class="cart-item">
                            <a class="cart-item__image" href="${course.page}" aria-label="View ${course.title}">
                                <img src="${course.image}" alt="${course.title}" loading="lazy" decoding="async">
                            </a>
                            <div class="cart-item__details">
                                <span>${course.category}</span>
                                <h2>${course.title}</h2>
                                <strong>৳ ${Number(course.price.replace(/[^\d]/g, "")).toLocaleString("en-BD")}</strong>
                                <div class="cart-item__actions">
                                    <a href="${course.page}">View course</a>
                                    <a class="cart-item__continue" href="${course.page}" data-enroll-course="${course.id}">Continue processing</a>
                                    <button type="button" data-remove-course="${course.id}" aria-label="Remove ${course.title} from cart">Remove</button>
                                </div>
                            </div>
                        </article>
                    `).join("")}
                </div>
                <aside class="cart-summary">
                    <h2>Order summary</h2>
                    <p><span>Courses</span><strong>${courses.length}</strong></p>
                    <p class="cart-summary__total"><span>Total</span><strong>৳ ${total.toLocaleString("en-BD")}</strong></p>
                    <a class="page-button" href="courses.html">Continue shopping</a>
                    <button class="cart-clear-button" type="button" data-clear-cart>Clear cart</button>
                </aside>
            </div>
        `;
    };

    container.addEventListener("click", (event) => {
        const continueButton = event.target.closest("[data-enroll-course]");
        if (continueButton) {
            const courseId = continueButton.dataset.enrollCourse;
            if (!Object.prototype.hasOwnProperty.call(COURSE_CATALOG, courseId)) {
                event.preventDefault();
                console.error(`Cannot continue enrollment for unknown course "${courseId}".`);
                return;
            }
            sessionStorage.setItem("pendingCourse", courseId);
            return;
        }

        const removeButton = event.target.closest("[data-remove-course]");
        if (removeButton) {
            const courseId = removeButton.dataset.removeCourse;
            localStorage.setItem(
                CART_KEY,
                JSON.stringify(getCartItems().filter((item) => item !== courseId))
            );
            updateCartBadge();
            renderCart();
            return;
        }

        if (event.target.closest("[data-clear-cart]")) {
            localStorage.setItem(CART_KEY, "[]");
            updateCartBadge();
            renderCart();
        }
    });

    renderCart();
}

function updateNavbarAccount() {
    document.querySelectorAll(".account-links").forEach((container) => {
        const user = getUser();
        if (!getSession() || !user) return;
        container.innerHTML = "";
    });

    document.querySelectorAll(".nav-container nav").forEach((navigation) => {
        const user = getUser();
        navigation.querySelector(".nav-cart-link")?.remove();
        navigation.querySelector(".nav-student-avatar")?.remove();
        if (!getSession() || !user) return;

        const cartLink = document.createElement("a");
        cartLink.className = "nav-cart-link";
        cartLink.href = "cart.html";
        cartLink.title = "Shopping cart";
        cartLink.innerHTML = `
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 1.9-1.4L21 8H6"></path>
                <circle cx="10" cy="20" r="1"></circle>
                <circle cx="18" cy="20" r="1"></circle>
            </svg>
            <span class="nav-cart-count" aria-hidden="true">0</span>
        `;

        const initial = (user.name || user.phone || "S").trim().charAt(0).toUpperCase();
        const link = document.createElement("a");
        link.className = "nav-student-avatar";
        link.href = "student-dashboard.html";
        link.title = "Student dashboard";
        link.setAttribute("aria-label", `Open ${initial} student dashboard`);
        if (user.profileImage) {
            link.classList.add("nav-student-avatar-image");
            link.innerHTML = `<img src="${user.profileImage}" alt="${initial} profile">`;
        } else {
            link.textContent = initial;
        }
        navigation.appendChild(cartLink);
        navigation.appendChild(link);
    });
    updateCartBadge();
}

function showAuthMessage(form, message, isError = true) {
    let element = form.querySelector(".auth-message");
    if (!element) {
        element = document.createElement("p");
        element.className = "auth-message";
        form.prepend(element);
    }
    element.textContent = message;
    element.className = `auth-message ${isError ? "auth-message-error" : "auth-message-success"}`;
}

async function setupRegistration() {
    const form = document.querySelector(".register-card .auth-form");
    if (!form) return;

    const savedProfile = getUser();
    const savedFields = {
        phone: "phone",
        name: "name",
        email: "email",
        father_name: "fatherName",
        father_phone: "fatherPhone",
        guardian_name: "guardianName",
        guardian_phone: "guardianPhone",
        address: "address",
        employee_id: "employeeId",
        nid_number: "nidNumber"
    };
    for (const [inputName, userField] of Object.entries(savedFields)) {
        const input = form.elements.namedItem(inputName);
        if (input && savedProfile?.[userField]) input.value = savedProfile[userField];
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }

        const data = new FormData(form);
        const password = String(data.get("password") || "");
        const confirmation = String(data.get("password_confirmation") || "");

        if (password !== confirmation) {
            showAuthMessage(form, "পাসওয়ার্ড দুটি মিলছে না।");
            document.querySelector("#confirm-password")?.focus();
            return;
        }

        if (password.length < 8) {
            showAuthMessage(form, "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।");
            document.querySelector("#register-password")?.focus();
            return;
        }

        const user = {
            phone: String(data.get("phone") || "").trim(),
            name: String(data.get("name") || "").trim(),
            email: String(data.get("email") || "").trim(),
            fatherName: String(data.get("father_name") || "").trim(),
            fatherPhone: String(data.get("father_phone") || "").trim(),
            guardianName: String(data.get("guardian_name") || "").trim(),
            guardianPhone: String(data.get("guardian_phone") || "").trim(),
            address: String(data.get("address") || "").trim(),
            employeeId: String(data.get("employee_id") || "").trim(),
            nidNumber: String(data.get("nid_number") || "").trim(),
            profileImage: ""
        };

        let result;
        try {
            result = await requestApi("/api/auth/register", {
                method: "POST",
                body: JSON.stringify({ ...user, password })
            });
        } catch (error) {
            showAuthMessage(form, error.message);
            return;
        }
        saveAuthenticatedUser(result.user);
        startPresenceHeartbeat();
        showAuthMessage(form, "রেজিস্ট্রেশন সম্পন্ন হয়েছে। হোমপেজে নিয়ে যাওয়া হচ্ছে...", false);
        if (completePendingCartAdd()) {
            showAuthMessage(form, "রেজিস্ট্রেশন সম্পন্ন হয়েছে। Cart-এ নিয়ে যাওয়া হচ্ছে...", false);
            setTimeout(() => {
                window.location.href = "cart.html";
            }, 300);
            return;
        }
        const pendingCourse = sessionStorage.getItem("pendingCourse");
        setTimeout(() => {
            window.location.href = pendingCourse && COURSE_CATALOG[pendingCourse]
                ? COURSE_CATALOG[pendingCourse].page
                : "index.html";
        }, 300);
    });
}

async function setupLogin() {
    const form = document.querySelector(".login-card .auth-form");
    if (!form) return;

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }

        const data = new FormData(form);
        const phone = String(data.get("phone") || "").trim();
        const password = String(data.get("password") || "");
        let result;
        try {
            result = await requestApi("/api/auth/login", {
                method: "POST",
                body: JSON.stringify({ phone, password })
            });
        } catch (error) {
            showAuthMessage(form, error.message);
            return;
        }

        saveAuthenticatedUser(result.user);
        startPresenceHeartbeat();
        showAuthMessage(form, "লগইন সফল। হোমপেজে নিয়ে যাওয়া হচ্ছে...", false);
        if (completePendingCartAdd()) {
            showAuthMessage(form, "লগইন সফল। Cart-এ নিয়ে যাওয়া হচ্ছে...", false);
            setTimeout(() => {
                window.location.href = "cart.html";
            }, 500);
            return;
        }
        const pendingCourse = sessionStorage.getItem("pendingCourse");
        if (pendingCourse) {
            setTimeout(() => {
                window.location.href = COURSE_CATALOG[pendingCourse]?.page || "index.html";
            }, 500);
            return;
        }
        setTimeout(() => {
            window.location.href = "index.html";
        }, 500);
    });
}

function setupDashboard() {
    if (!document.body.classList.contains("dashboard-page")) return;

    if (!getSession()) {
        window.location.href = "login.html";
        return;
    }

    const user = getUser();
    if (!user) {
        localStorage.removeItem(SESSION_KEY);
        window.location.href = "login.html";
        return;
    }

    const initial = (user.name || user.phone || "S").trim().charAt(0).toUpperCase();
    const profileImage = document.querySelector("#dashboard-profile-image");
    const profileInitial = document.querySelector("#dashboard-profile-initial");
    const nameElement = document.querySelector("#dashboard-name");

    if (nameElement) nameElement.textContent = user.name;
    if (profileInitial) profileInitial.textContent = initial;
    if (profileImage) {
        if (user.profileImage) {
            profileImage.src = user.profileImage;
            profileImage.hidden = false;
            if (profileInitial) {
                profileInitial.hidden = true;
                profileInitial.style.display = "none";
            }
        } else {
            profileImage.hidden = true;
        }
    }

    document.querySelectorAll("[data-user-field]").forEach((element) => {
        const field = element.dataset.userField;
        element.textContent = user[field] || "Not provided";
    });

    document.querySelectorAll("[data-edit-field]").forEach((input) => {
        const field = input.dataset.editField;
        input.value = user[field] || "";
    });

    const editInfoButton = document.querySelector("#edit-student-info");
    const infoEditForm = document.querySelector("#student-info-edit-form");
    const cancelInfoButton = document.querySelector("#cancel-student-info");
    const infoPasswordInput = document.querySelector("#edit-login-password");

    function setInfoEditMode(editing) {
        document.querySelectorAll("[data-user-field]").forEach((element) => {
            element.hidden = editing;
        });
        document.querySelectorAll("[data-edit-field]").forEach((input) => {
            input.hidden = !editing;
        });
        if (infoEditForm) infoEditForm.hidden = !editing;
        if (editInfoButton) {
            editInfoButton.textContent = editing ? "Editing" : "Edit";
            editInfoButton.disabled = editing;
        }
        if (editing) infoPasswordInput?.focus();
    }

    editInfoButton?.addEventListener("click", () => setInfoEditMode(true));
    cancelInfoButton?.addEventListener("click", () => setInfoEditMode(false));

    infoEditForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const password = infoPasswordInput?.value || "";

        const changes = {};
        document.querySelectorAll("[data-edit-field]").forEach((input) => {
            const field = input.dataset.editField;
            changes[field] = input.value.trim();
        });

        let result;
        try {
            result = await requestApi("/api/me/profile", {
                method: "PATCH",
                body: JSON.stringify({ ...changes, currentPassword: password })
            });
        } catch (error) {
            showAuthMessage(infoEditForm, error.message);
            infoPasswordInput?.focus();
            return;
        }
        user = result.user;
        saveAuthenticatedUser(user);
        document.querySelectorAll("[data-user-field]").forEach((element) => {
            const field = element.dataset.userField;
            element.textContent = user[field] || "Not provided";
        });

        const updatedName = user.name || "Student";
        const nameElement = document.querySelector("#dashboard-name");
        if (nameElement) nameElement.textContent = updatedName;
        if (!user.profileImage && profileInitial) {
            profileInitial.textContent = updatedName.trim().charAt(0).toUpperCase();
        }

        showAuthMessage(infoEditForm, "তথ্য আপডেট হয়েছে।", false);
        setInfoEditMode(false);
        updateNavbarAccount();
    });

    const imageInput = document.querySelector("#profile-image-input");
    const removeButton = document.querySelector("#remove-profile-image");
    const cropModal = document.querySelector("#profile-crop-modal");
    const cropCanvas = document.querySelector("#profile-crop-canvas");
    const cropZoom = document.querySelector("#profile-crop-zoom");
    const cropConfirm = document.querySelector("#profile-crop-confirm");
    const cropCancel = document.querySelector("#profile-crop-cancel");
    let cropImage = null;
    let cropZoomValue = 1;
    let cropOffsetX = 0;
    let cropOffsetY = 0;
    let dragStartX = 0;
    let dragStartY = 0;
    let startOffsetX = 0;
    let startOffsetY = 0;

    function drawCropPreview() {
        if (!cropImage || !cropCanvas) return;
        const context = cropCanvas.getContext("2d");
        const width = cropCanvas.width;
        const height = cropCanvas.height;
        context.clearRect(0, 0, width, height);
        context.fillStyle = "#eef0f3";
        context.fillRect(0, 0, width, height);

        const baseScale = Math.max(width / cropImage.naturalWidth, height / cropImage.naturalHeight);
        const scale = baseScale * cropZoomValue;
        const drawWidth = cropImage.naturalWidth * scale;
        const drawHeight = cropImage.naturalHeight * scale;
        const maxOffsetX = Math.max(0, (drawWidth - width) / 2);
        const maxOffsetY = Math.max(0, (drawHeight - height) / 2);
        cropOffsetX = Math.max(-maxOffsetX, Math.min(maxOffsetX, cropOffsetX));
        cropOffsetY = Math.max(-maxOffsetY, Math.min(maxOffsetY, cropOffsetY));

        context.drawImage(
            cropImage,
            (width - drawWidth) / 2 + cropOffsetX,
            (height - drawHeight) / 2 + cropOffsetY,
            drawWidth,
            drawHeight
        );
    }

    function closeCropModal() {
        if (cropModal) cropModal.hidden = true;
        cropImage = null;
        cropZoomValue = 1;
        cropOffsetX = 0;
        cropOffsetY = 0;
        if (cropZoom) cropZoom.value = "1";
        if (imageInput) imageInput.value = "";
    }

    imageInput?.addEventListener("change", () => {
        const file = imageInput.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            showAuthMessage(document.querySelector(".dashboard-password-form"), "শুধু ছবি নির্বাচন করুন।");
            return;
        }
        if (file.size > 2 * 1024 * 1024) {
            showAuthMessage(document.querySelector(".dashboard-password-form"), "ছবির আকার ২ MB-এর নিচে দিন।");
            imageInput.value = "";
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            cropImage = new Image();
            cropImage.onload = () => {
                cropZoomValue = 1;
                cropOffsetX = 0;
                cropOffsetY = 0;
                if (cropModal) cropModal.hidden = false;
                if (cropZoom) cropZoom.value = "1";
                drawCropPreview();
            };
            cropImage.src = String(reader.result);
        };
        reader.readAsDataURL(file);
    });

    cropZoom?.addEventListener("input", () => {
        cropZoomValue = Number(cropZoom.value);
        drawCropPreview();
    });

    cropCanvas?.addEventListener("pointerdown", (event) => {
        if (!cropImage) return;
        dragStartX = event.clientX;
        dragStartY = event.clientY;
        startOffsetX = cropOffsetX;
        startOffsetY = cropOffsetY;
        cropCanvas.setPointerCapture(event.pointerId);
    });

    cropCanvas?.addEventListener("pointermove", (event) => {
        if (!cropCanvas.hasPointerCapture(event.pointerId)) return;
        cropOffsetX = startOffsetX + event.clientX - dragStartX;
        cropOffsetY = startOffsetY + event.clientY - dragStartY;
        drawCropPreview();
    });

    cropCancel?.addEventListener("click", closeCropModal);
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && cropModal && !cropModal.hidden) closeCropModal();
    });

    cropConfirm?.addEventListener("click", async () => {
        if (!cropImage || !cropCanvas) return;
        const cropped = cropCanvas.toDataURL("image/jpeg", 0.82);
        try {
            const result = await requestApi("/api/me/profile", {
                method: "PATCH",
                body: JSON.stringify({ profileImage: cropped })
            });
            user = result.user;
            saveAuthenticatedUser(user);
        } catch (error) {
            showAuthMessage(document.querySelector(".dashboard-password-form"), error.message);
            return;
        }
        if (profileImage) {
            profileImage.src = cropped;
            profileImage.hidden = false;
        }
        if (profileInitial) profileInitial.hidden = true;
        updateNavbarAccount();
        closeCropModal();
    });

    removeButton?.addEventListener("click", async () => {
        try {
            const result = await requestApi("/api/me/profile", {
                method: "PATCH",
                body: JSON.stringify({ profileImage: "" })
            });
            user = result.user;
            saveAuthenticatedUser(user);
        } catch (error) {
            showAuthMessage(document.querySelector(".dashboard-password-form"), error.message);
            return;
        }
        if (profileImage) profileImage.hidden = true;
        if (profileInitial) {
            profileInitial.hidden = false;
            profileInitial.textContent = initial;
        }
        if (imageInput) imageInput.value = "";
        updateNavbarAccount();
    });

    const passwordForm = document.querySelector(".dashboard-password-form");
    passwordForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const data = new FormData(passwordForm);
        const currentPassword = String(data.get("current_password") || "");
        const newPassword = String(data.get("new_password") || "");
        const confirmPassword = String(data.get("confirm_password") || "");

        if (newPassword.length < 8) {
            showAuthMessage(passwordForm, "নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।");
            return;
        }
        if (newPassword !== confirmPassword) {
            showAuthMessage(passwordForm, "নতুন পাসওয়ার্ড দুটি মিলছে না।");
            return;
        }

        try {
            await requestApi("/api/me/password", {
                method: "POST",
                body: JSON.stringify({ currentPassword, newPassword })
            });
        } catch (error) {
            showAuthMessage(passwordForm, error.message);
            return;
        }
        passwordForm.reset();
        showAuthMessage(passwordForm, "পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে।", false);
    });

    document.querySelector("#dashboard-logout")?.addEventListener("click", async () => {
        try {
            await requestApi("/api/auth/logout", { method: "POST", body: "{}" });
        } catch (error) {
            console.error("Could not sign out from the server.", error);
        }
        clearAuthenticatedUser();
        window.location.href = "index.html";
    });
}

document.addEventListener("DOMContentLoaded", async () => {
    await restoreServerSession();
    setupSocialIcons();
    updateNavbarAccount();
    setupRegistration();
    setupLogin();
    setupDashboard();
    setupContactForm();
    setupCourseEnrollment();
    setupAddToCart();
    setupCartPage();
    setupMyCourses();
    setupCourseLessonVideo();
});
