document.addEventListener("DOMContentLoaded", () => {
    const trigger = document.querySelector(".hero-video[data-video-src]");
    const modal = document.querySelector("#learn-by-doing-video");
    const closeButton = modal?.querySelector(".home-video-close");
    const frame = modal?.querySelector(".home-video-frame");
    const video = modal?.querySelector("video");
    const message = modal?.querySelector(".home-video-message");

    if (!trigger || !modal || !closeButton || !frame || !video || !message) return;

    function closeModal() {
        modal.hidden = true;
        video.pause();
        video.removeAttribute("src");
        video.load();
        frame.hidden = true;
        message.hidden = true;
        document.body.classList.remove("home-video-open");
        trigger.focus();
    }

    trigger.addEventListener("click", () => {
        modal.hidden = false;
        document.body.classList.add("home-video-open");
        video.src = trigger.dataset.videoSrc;
        frame.hidden = false;
        message.hidden = true;
        video.play().catch(() => {
            message.textContent = "ভিডিওটি স্বয়ংক্রিয়ভাবে চালু হয়নি। প্লে বাটনে চাপ দিয়ে চালু করুন।";
            message.hidden = false;
        });
        closeButton.focus();
    });

    video.addEventListener("error", () => {
        message.textContent = "ভিডিওটি লোড করা যায়নি। পরে আবার চেষ্টা করুন।";
        message.hidden = false;
    });

    closeButton.addEventListener("click", closeModal);
    modal.addEventListener("click", (event) => {
        if (event.target === modal) closeModal();
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !modal.hidden) closeModal();
    });
});
