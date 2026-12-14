const adminPage = document.body.dataset.adminPage || "overview";
const loginView = document.querySelector("#login-view");
const dashboardView = document.querySelector("#dashboard-view");
const loginForm = document.querySelector("#admin-login-form");
const loginMessage = document.querySelector("#login-message");
const dashboardMessage = document.querySelector("#dashboard-message");
const tableBody = document.querySelector("#users-table-body");
const emptyState = document.querySelector("#empty-state");
const userSearch = document.querySelector("#user-search");
const statusFilter = document.querySelector("#status-filter");
const paymentStatusFilter = document.querySelector("#payment-status-filter");
const userModal = document.querySelector("#user-modal");
const enrollmentsTableBody = document.querySelector("#enrollments-table-body");
const enrollmentsEmptyState = document.querySelector("#enrollments-empty-state");
let users = [];
let enrollments = [];
let selectedUser = null;
let refreshTimer = null;
let courseVideos = {};

const fieldLabels = [
    ["phone", "মোবাইল"],
    ["email", "ইমেইল"],
    ["fatherName", "পিতার নাম"],
    ["fatherPhone", "পিতার মোবাইল"],
    ["guardianName", "অভিভাবকের নাম"],
    ["guardianPhone", "অভিভাবকের মোবাইল"],
    ["employeeId", "এমপ্লয়ি আইডি"],
    ["nidNumber", "এনআইডি নম্বর"],
    ["address", "ঠিকানা"],
    ["createdAt", "রেজিস্ট্রেশন"],
    ["lastLoginAt", "সর্বশেষ লগইন"]
];

async function requestJson(path, options = {}) {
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
    if (response.status === 204) return {};
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "অনুরোধ সম্পন্ন করা যায়নি।");
    return result;
}

function showMessage(element, message, isError = true) {
    if (!element) return;
    element.textContent = message;
    element.classList.toggle("success", !isError);
    element.hidden = false;
}

function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function renderStats() {
    const pendingCount = enrollments.filter((enrollment) => enrollment.status === "pending").length;
    const stats = {
        "#total-users": users.length,
        "#online-users": users.filter((user) => user.isOnline).length,
        "#active-users": users.filter((user) => user.isActive).length,
        "#suspended-users": users.filter((user) => !user.isActive).length,
        "#pending-payments": pendingCount
    };
    for (const [selector, value] of Object.entries(stats)) {
        const node = document.querySelector(selector);
        if (node) node.textContent = String(value);
    }
    const updated = document.querySelector("#last-updated");
    if (updated) {
        updated.textContent = `সর্বশেষ আপডেট ${new Intl.DateTimeFormat("bn-BD", { timeStyle: "short" }).format(new Date())}`;
    }
}

function getEnrollmentStatus(status) {
    if (status === "approved") return { label: "অনুমোদিত", className: "status-active" };
    if (status === "cancelled") return { label: "বাতিল", className: "status-cancelled" };
    return { label: "যাচাই বাকি", className: "status-pending" };
}

function renderDashboardSummaries() {
    const recentStudentsBody = document.querySelector("#recent-students-body");
    if (recentStudentsBody) {
        recentStudentsBody.replaceChildren();
        const recentStudents = users;
        const noStudents = document.querySelector("#recent-students-empty");
        if (noStudents) noStudents.hidden = recentStudents.length !== 0;
        for (const user of recentStudents) {
            const row = element("tr");
            const identity = element("td");
            const nameBlock = element("div", "payment-student");
            nameBlock.append(element("strong", "", user.name || "নাম নেই"));
            nameBlock.append(element("small", "", `ID: ${user.id.slice(0, 8)}`));
            identity.append(nameBlock);
            row.append(identity);
            const contactCell = element("td");
            const contacts = element("div", "contact-cell");
            contacts.append(element("span", "", user.phone || "—"));
            contacts.append(element("span", "", user.email || "—"));
            contactCell.append(contacts);
            row.append(contactCell);
            row.append(element(
                "td",
                "",
                user.isActive ? "সক্রিয়" : "স্থগিত"
            ));
            recentStudentsBody.append(row);
        }
    }

    const recentPaymentsBody = document.querySelector("#recent-payments-body");
    if (recentPaymentsBody) {
        recentPaymentsBody.replaceChildren();
        const recentPayments = enrollments;
        const noPayments = document.querySelector("#recent-payments-empty");
        if (noPayments) noPayments.hidden = recentPayments.length !== 0;
        for (const enrollment of recentPayments) {
            const row = element("tr");
            const studentCourse = element("td");
            const details = element("div", "payment-student");
            details.append(element("strong", "", enrollment.studentName || "নাম নেই"));
            details.append(element("small", "", enrollment.courseTitle || enrollment.courseId));
            studentCourse.append(details);
            row.append(studentCourse);
            row.append(element("td", "transaction-id", enrollment.transactionId || "—"));
            const status = getEnrollmentStatus(enrollment.status);
            row.append(element(
                "td",
                `status-badge ${status.className}`,
                status.label
            ));
            recentPaymentsBody.append(row);
        }
    }
}

function renderUsers() {
    if (!tableBody || !emptyState || !userSearch || !statusFilter) return;
    const query = userSearch.value.trim().toLocaleLowerCase();
    const filter = statusFilter.value;
    const filteredUsers = users.filter((user) => {
        const matchesQuery = [user.name, user.phone, user.email, user.employeeId]
            .some((value) => String(value || "").toLocaleLowerCase().includes(query));
        const matchesStatus = filter === "all" ||
            (filter === "online" && user.isOnline) ||
            (filter === "active" && user.isActive) ||
            (filter === "suspended" && !user.isActive);
        return matchesQuery && matchesStatus;
    });

    tableBody.replaceChildren();
    emptyState.hidden = filteredUsers.length !== 0;
    for (const user of filteredUsers) {
        const row = element("tr");
        const identityCell = element("td");
        const identity = element("div", "user-cell");
        identity.append(element("span", "user-avatar", (user.name || "S").trim().charAt(0).toUpperCase()));
        const nameBlock = element("span");
        nameBlock.append(element("strong", "", user.name || "নাম নেই"));
        nameBlock.append(element("small", "", `ID: ${user.id.slice(0, 8)}`));
        identity.append(nameBlock);
        identityCell.append(identity);
        row.append(identityCell);

        const contactCell = element("td");
        const contact = element("div", "contact-cell");
        contact.append(element("span", "", user.phone || "—"));
        contact.append(element("span", "", user.email || "—"));
        contactCell.append(contact);
        row.append(contactCell);
        row.append(element("td", "", formatDate(user.createdAt)));
        row.append(element("td", "", formatDate(user.lastLoginAt)));

        const presenceCell = element("td");
        presenceCell.append(element("span", `status-badge ${user.isOnline ? "status-online" : "status-offline"}`, user.isOnline ? "অনলাইনে" : "অফলাইনে"));
        row.append(presenceCell);
        const accountCell = element("td");
        accountCell.append(element("span", `status-badge ${user.isActive ? "status-active" : "status-suspended"}`, user.isActive ? "সক্রিয়" : "স্থগিত"));
        row.append(accountCell);

        const actionCell = element("td");
        const viewButton = element("button", "row-button", "বিস্তারিত");
        viewButton.type = "button";
        viewButton.addEventListener("click", () => openUser(user));
        actionCell.append(viewButton);
        row.append(actionCell);
        tableBody.append(row);
    }
}

function renderEnrollments() {
    renderDashboardSummaries();
    if (!enrollmentsTableBody || !enrollmentsEmptyState) return;
    const filter = paymentStatusFilter ? paymentStatusFilter.value : "all";
    const filteredEnrollments = enrollments.filter((enrollment) =>
        filter === "all" || enrollment.status === filter
    );
    enrollmentsTableBody.replaceChildren();
    enrollmentsEmptyState.hidden = filteredEnrollments.length !== 0;
    for (const enrollment of filteredEnrollments) {
        const row = element("tr");
        const studentCell = element("td");
        const student = element("div", "payment-student");
        student.append(element("strong", "", enrollment.studentName || "নাম নেই"));
        student.append(element("small", "", enrollment.phone || enrollment.email || "—"));
        studentCell.append(student);
        row.append(studentCell);

        const courseCell = element("td");
        const course = element("div", "payment-course");
        course.append(element("strong", "", enrollment.courseTitle || enrollment.courseId));
        course.append(element("small", "", enrollment.amount || "—"));
        courseCell.append(course);
        row.append(courseCell);

        row.append(element("td", "", enrollment.paymentMethod || "—"));
        row.append(element("td", "transaction-id", enrollment.transactionId || "—"));
        row.append(element("td", "", formatDate(enrollment.submittedAt)));

        const status = getEnrollmentStatus(enrollment.status);
        row.append(element(
            "td",
            `status-badge ${status.className}`,
            status.label
        ));

        const actionCell = element("td");
        if (enrollment.status === "pending") {
            const approveButton = element("button", "row-button approve-payment-button", "অনুমোদন");
            approveButton.type = "button";
            approveButton.addEventListener("click", () => reviewEnrollment(enrollment, "approve", approveButton));
            actionCell.append(approveButton);

            const cancelButton = element("button", "row-button cancel-payment-button", "বাতিল");
            cancelButton.type = "button";
            cancelButton.addEventListener("click", () => {
                if (window.confirm(`Transaction ID ${enrollment.transactionId} বাতিল করবেন? শিক্ষার্থী নতুন Transaction ID জমা দিতে পারবে।`)) {
                    reviewEnrollment(enrollment, "cancel", cancelButton);
                }
            });
            actionCell.append(cancelButton);
        }
        row.append(actionCell);
        enrollmentsTableBody.append(row);
    }
}

function renderDetails(user) {
    const container = document.querySelector("#modal-user-details");
    if (!container) return;
    container.replaceChildren();
    for (const [field, label] of fieldLabels) {
        const detail = element("div", "detail-item");
        detail.append(element("span", "", label));
        detail.append(element("strong", "", field.endsWith("At") ? formatDate(user[field]) : (user[field] || "তথ্য দেওয়া হয়নি")));
        container.append(detail);
    }
    const status = document.querySelector("#modal-user-status");
    const toggleButton = document.querySelector("#toggle-user-status");
    if (!status || !toggleButton) return;
    status.className = `status-badge ${user.isActive ? "status-active" : "status-suspended"}`;
    status.textContent = user.isActive ? "সক্রিয় অ্যাকাউন্ট" : "স্থগিত অ্যাকাউন্ট";
    toggleButton.textContent = user.isActive ? "অ্যাকাউন্ট স্থগিত করুন" : "অ্যাকাউন্ট পুনরায় চালু করুন";
    toggleButton.classList.toggle("suspend-button", user.isActive);
}

function openUser(user) {
    selectedUser = user;
    const name = document.querySelector("#modal-user-name");
    if (name) name.textContent = user.name || "শিক্ষার্থী";
    renderDetails(user);
    if (userModal) userModal.hidden = false;
}

function closeUser() {
    if (userModal) userModal.hidden = true;
    selectedUser = null;
}

async function loadUsers() {
    const result = await requestJson("/api/admin/users", { method: "GET", headers: {} });
    users = result.users;
    renderStats();
    renderUsers();
    renderDashboardSummaries();
    if (selectedUser) {
        const updated = users.find((user) => user.id === selectedUser.id);
        if (updated) {
            selectedUser = updated;
            renderDetails(updated);
        } else {
            closeUser();
        }
    }
}

async function loadEnrollments() {
    const result = await requestJson("/api/admin/enrollments", { method: "GET", headers: {} });
    enrollments = result.enrollments;
    renderStats();
    renderEnrollments();
}

function renderCourseVideos() {
    const select = document.querySelector("#course-video-course");
    const body = document.querySelector("#course-video-body");
    const count = document.querySelector("#course-video-count");
    if (!select || !body) return;
    const lessons = courseVideos[select.value] || [];
    const byNumber = new Map(lessons.map((lesson) => [Number(lesson.number), lesson]));
    body.replaceChildren();
    let videoCount = 0;
    for (let number = 1; number <= 20; number++) {
        const lesson = byNumber.get(number) || {};
        const row = element("tr");
        row.append(element("td", "", ""));
        row.lastElementChild.append(element("span", "course-video-row-number", String(number).padStart(2, "0")));
        const titleCell = element("td");
        const titleInput = element("input");
        titleInput.type = "text";
        titleInput.maxLength = 180;
        titleInput.value = lesson.title || "";
        titleInput.placeholder = `Lesson ${number} title`;
        titleInput.dataset.lessonNumber = String(number);
        titleInput.dataset.lessonField = "title";
        titleCell.append(titleInput);
        row.append(titleCell);
        const videoCell = element("td");
        const fileInput = element("input");
        fileInput.type = "file";
        fileInput.accept = "video/mp4,video/webm,video/ogg,video/quicktime";
        fileInput.className = "course-video-file";
        fileInput.dataset.lessonNumber = String(number);
        fileInput.dataset.lessonField = "file";
        videoCell.append(fileInput);
        if (lesson.url) {
            const current = element("small", "course-video-current", `বর্তমান: ${lesson.url}`);
            videoCell.append(current);
        }
        row.append(videoCell);
        body.append(row);
        if (lesson.url) videoCount++;
    }
    if (count) count.textContent = `${videoCount} / 20 video`;
}

async function loadCourseVideos() {
    const result = await requestJson("/api/admin/course-videos", { method: "GET", headers: {} });
    courseVideos = result.courseVideos || {};
    renderCourseVideos();
}

async function saveCourseVideos() {
    const select = document.querySelector("#course-video-course");
    const body = document.querySelector("#course-video-body");
    const saveButton = document.querySelector("#course-video-save");
    if (!select || !body || !saveButton) return;
    const lessons = [];
    const existingLessons = courseVideos[select.value] || [];
    for (const existing of existingLessons) {
        lessons.push({
            number: Number(existing.number),
            title: "",
            url: existing.url || ""
        });
    }
    body.querySelectorAll("[data-lesson-field]").forEach((input) => {
        const number = Number(input.dataset.lessonNumber);
        let lesson = lessons.find((item) => item.number === number);
        if (!lesson) {
            lesson = { number, title: "", url: "" };
            lessons.push(lesson);
        }
        if (input.dataset.lessonField === "title") {
            lesson.title = input.value.trim();
        }
    });
    saveButton.disabled = true;
    try {
        await requestJson("/api/admin/course-videos", {
            method: "PUT",
            body: JSON.stringify({ courseId: select.value, lessons })
        });

        for (const fileInput of body.querySelectorAll('[data-lesson-field="file"]')) {
            const file = fileInput.files && fileInput.files[0];
            if (!file) continue;
            if (file.size > 500 * 1024 * 1024) {
                throw new Error("Video file সর্বোচ্চ 500 MB হতে পারে।");
            }
            const number = fileInput.dataset.lessonNumber;
            const uploadResponse = await fetch(
                `/api/admin/course-videos/${encodeURIComponent(select.value)}/${encodeURIComponent(number)}/upload?filename=${encodeURIComponent(file.name)}`,
                {
                    method: "PUT",
                    credentials: "same-origin",
                    headers: { "Content-Type": file.type || "application/octet-stream" },
                    body: file
                }
            );
            const uploadResult = await uploadResponse.json();
            if (!uploadResponse.ok) throw new Error(uploadResult.error || "Video upload করা যায়নি।");
        }
        await loadCourseVideos();
        showMessage(dashboardMessage, "Course videos save হয়েছে। Payment approved শিক্ষার্থীরা এখন এগুলো দেখতে পারবে।", false);
    } catch (error) {
        showMessage(dashboardMessage, error.message);
    } finally {
        saveButton.disabled = false;
    }
}

async function loadPageData() {
    if (adminPage === "students") return loadUsers();
    if (adminPage === "payments") return loadEnrollments();
    if (adminPage === "courses") return loadCourseVideos();
    await Promise.all([loadUsers(), loadEnrollments()]);
}

async function reviewEnrollment(enrollment, action, button) {
    button.disabled = true;
    try {
        await requestJson(
            `/api/admin/enrollments/${encodeURIComponent(enrollment.userId)}/${encodeURIComponent(enrollment.courseId)}/${action}`,
            { method: "PUT", body: "{}" }
        );
        showMessage(
            dashboardMessage,
            action === "approve"
                ? "Payment অনুমোদিত হয়েছে; শিক্ষার্থীর class access চালু।"
                : "Payment বাতিল করা হয়েছে; শিক্ষার্থী নতুন Transaction ID জমা দিতে পারবে।",
            false
        );
        await loadEnrollments();
    } catch (error) {
        showMessage(dashboardMessage, error.message);
        button.disabled = false;
    }
}

async function showAdminPage() {
    await loadPageData();
    loginView.hidden = true;
    dashboardView.hidden = false;
    const courseSelect = document.querySelector("#course-video-course");
    const saveButton = document.querySelector("#course-video-save");
    if (courseSelect) courseSelect.addEventListener("change", renderCourseVideos);
    if (saveButton) saveButton.addEventListener("click", saveCourseVideos);
    const courseBody = document.querySelector("#course-video-body");
    if (courseBody) {
        courseBody.addEventListener("input", () => {
            const count = document.querySelector("#course-video-count");
            if (count) {
                let videoCount = 0;
                for (const fileInput of courseBody.querySelectorAll('[data-lesson-field="file"]')) {
                    if (fileInput.files && fileInput.files.length) videoCount++;
                }
                const existingCount = (courseVideos[document.querySelector("#course-video-course").value] || [])
                    .filter((lesson) => lesson.url).length;
                count.textContent = `${Math.max(videoCount, existingCount)} / 20 video`;
            }
        });
        courseBody.addEventListener("change", () => {
            const count = document.querySelector("#course-video-count");
            if (!count) return;
            let videoCount = 0;
            for (const fileInput of courseBody.querySelectorAll('[data-lesson-field="file"]')) {
                if (fileInput.files && fileInput.files.length) videoCount++;
            }
            const existingCount = (courseVideos[document.querySelector("#course-video-course").value] || [])
                .filter((lesson) => lesson.url).length;
            count.textContent = `${new Set([
                ...[...courseBody.querySelectorAll('[data-lesson-field="file"]')].map((input, index) =>
                    input.files && input.files.length ? Number(input.dataset.lessonNumber) : null),
                ...((courseVideos[document.querySelector("#course-video-course").value] || [])
                    .filter((lesson) => lesson.url)
                    .map((lesson) => Number(lesson.number)))
            ].filter((number) => number !== null)).size} / 20 video`;
        });
    }
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
        loadPageData().catch((error) => showMessage(dashboardMessage, error.message));
    }, 20000);
}

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    loginMessage.hidden = true;
    const data = new FormData(loginForm);
    const button = loginForm.querySelector("button[type=submit]");
    button.disabled = true;
    try {
        await requestJson("/api/admin/login", {
            method: "POST",
            body: JSON.stringify({ username: data.get("username"), password: data.get("password") })
        });
        await showAdminPage();
        loginForm.reset();
        document.querySelector("#admin-username").value = "Ahasan";
    } catch (error) {
        showMessage(loginMessage, error.message);
    } finally {
        button.disabled = false;
    }
});

document.querySelector("#refresh-data")?.addEventListener("click", () => {
    loadPageData()
        .then(() => { dashboardMessage.hidden = true; })
        .catch((error) => showMessage(dashboardMessage, error.message));
});
userSearch?.addEventListener("input", renderUsers);
statusFilter?.addEventListener("change", renderUsers);
paymentStatusFilter?.addEventListener("change", renderEnrollments);
document.querySelector("#close-modal")?.addEventListener("click", closeUser);
userModal?.addEventListener("click", (event) => {
    if (event.target === userModal) closeUser();
});
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && userModal && !userModal.hidden) closeUser();
});

document.querySelector("#toggle-user-status")?.addEventListener("click", async () => {
    if (!selectedUser) return;
    const button = document.querySelector("#toggle-user-status");
    button.disabled = true;
    try {
        await requestJson(`/api/admin/users/${encodeURIComponent(selectedUser.id)}/status`, {
            method: "PUT",
            body: JSON.stringify({ isActive: !selectedUser.isActive })
        });
        showMessage(dashboardMessage, selectedUser.isActive ? "অ্যাকাউন্ট স্থগিত করা হয়েছে।" : "অ্যাকাউন্ট পুনরায় চালু হয়েছে।", false);
        await loadUsers();
    } catch (error) {
        showMessage(dashboardMessage, error.message);
    } finally {
        button.disabled = false;
    }
});

document.querySelector("#admin-logout").addEventListener("click", async () => {
    try {
        await requestJson("/api/auth/logout", { method: "POST", body: "{}" });
    } catch (error) {
        showMessage(dashboardMessage, error.message);
        return;
    }
    if (refreshTimer) clearInterval(refreshTimer);
    dashboardView.hidden = true;
    loginView.hidden = false;
    loginForm.reset();
    document.querySelector("#admin-username").value = "Ahasan";
});

showAdminPage().catch((error) => {
    if (!error.message.includes("অ্যাডমিন লগইন")) console.error("Could not check the admin session.", error);
});
