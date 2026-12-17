(function () {
    "use strict";

    const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
    const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
    const ALLOWED_EXT_RE = /\.(?:jpe?g|png|webp)$/i;
    const STAGE_SIZE = 200;
    const MASK_INSET = 12;
    const CROP_DIAMETER = STAGE_SIZE - MASK_INSET * 2;
    const EXPORT_SIZE = 512;
    const MIN_ZOOM = 1;
    const MAX_ZOOM = 3;
    const ZOOM_STEP = 0.15;

    const modalEl = document.getElementById("editProfileModal");
    const openBtn = document.getElementById("openEditProfileBtn");
    const openInfoBtn = document.getElementById("openEditInfoBtn");
    const changePhotoQuickBtn = document.getElementById("changePhotoQuickBtn");
    const avatarTriggerBtn = document.getElementById("profileAvatarTrigger");
    const form = document.getElementById("editProfileForm");
    const errorBox = document.getElementById("editProfileError");
    const saveBtn = document.getElementById("saveProfileBtn");
    const nameInput = document.getElementById("editNameInput");
    const emailInput = document.getElementById("editEmailInput");

    const displayNameEl = document.getElementById("profileDisplayName");
    const displayEmailEl = document.getElementById("profileDisplayEmail");
    const headerAvatarImg = document.getElementById("profileHeaderAvatarImg");
    const headerAvatarInitials = document.getElementById("profileHeaderAvatarInitials");
    const headerAvatarDefault = document.getElementById("profileHeaderAvatarDefault");
    const infoFullNameEl = document.getElementById("infoFullName");
    const infoEmailEl = document.getElementById("infoEmail");
    const infoPhotoStatusEl = document.getElementById("infoPhotoStatus");
    const statusToastEl = document.getElementById("profileStatusToast");

    const navUserNameEl = document.getElementById("navUserName");
    const navUserAvatarEl = document.getElementById("navUserAvatar");
    const navDropdownNameEl = document.getElementById("navDropdownName");
    const navDropdownEmailEl = document.getElementById("navDropdownEmail");
    const dockProfileIconEl = document.getElementById("dockProfileIcon");

    const dropZone = document.getElementById("avatarDropZone");
    const previewWrap = document.getElementById("editAvatarPreview");
    const previewImg = document.getElementById("editAvatarPreviewImg");
    const previewInitials = document.getElementById("editAvatarPreviewInitials");
    const previewDefault = document.getElementById("editAvatarPreviewDefault");
    const livePreviewCanvas = document.getElementById("editAvatarLiveCanvas");
    const fileInput = document.getElementById("avatarFileInput");
    const chooseAvatarBtn = document.getElementById("chooseAvatarBtn");
    const removeAvatarBtn = document.getElementById("removeAvatarBtn");

    const cropperBox = document.getElementById("avatarCropperBox");
    const cropStage = document.getElementById("avatarCropStage");
    const cropCanvas = document.getElementById("avatarCropCanvas");
    const zoomOutBtn = document.getElementById("cropZoomOutBtn");
    const zoomSlider = document.getElementById("cropZoomSlider");
    const zoomInBtn = document.getElementById("cropZoomInBtn");
    const zoomReadout = document.getElementById("cropZoomReadout");
    const resetCropBtn = document.getElementById("resetCropBtn");
    const cancelCropBtn = document.getElementById("cancelCropBtn");
    const applyCropBtn = document.getElementById("applyCropBtn");

    if (!modalEl || !form || !nameInput || !emailInput) {
        return;
    }

    const defaultAvatarTemplateEl = document.getElementById("spendlyDefaultAvatarTemplate");

    const fallbackDefaultAvatarSvgMarkup = '<svg class="spendly-default-avatar banknote-avatar default-dollar-bill" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true"><rect class="banknote-cast-shadow" x="6.8" y="14.5" width="36.6" height="22.6" rx="4.9"/><rect class="banknote-paper" x="5.5" y="12.5" width="37" height="23" rx="4.6"/><rect class="banknote-sheen" x="6.6" y="13.5" width="35" height="10.6" rx="3.9"/><rect class="banknote-frame" x="8.9" y="15.7" width="30.2" height="16.6" rx="2.4"/><circle class="banknote-medallion" cx="24" cy="24" r="5.3"/><path class="banknote-rupee" d="M21.6 20.3h5.1M21.6 22.55h5.1M22.5 20.3c2.65 0 4.05.95 4.05 2.55 0 1.6-1.4 2.55-4.05 2.55h-1.15l4.6 3.35"/><circle class="banknote-corner-dot" cx="11.7" cy="18.5" r="1.05"/><circle class="banknote-corner-dot" cx="36.3" cy="29.5" r="1.05"/><path class="banknote-detail-line" d="M14.2 29.45h3.2M30.6 18.55h3.2"/></svg>';

    function buildDefaultAvatarSvgMarkup(extraClasses) {
        let svgEl = null;
        if (defaultAvatarTemplateEl && defaultAvatarTemplateEl.content) {
            const templateSvg = defaultAvatarTemplateEl.content.querySelector("svg");
            if (templateSvg) {
                svgEl = templateSvg.cloneNode(true);
            }
        }
        if (!svgEl) {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = fallbackDefaultAvatarSvgMarkup;
            svgEl = wrapper.firstElementChild;
        }
        if (!svgEl) {
            return fallbackDefaultAvatarSvgMarkup;
        }
        (extraClasses || []).forEach(function (className) {
            svgEl.classList.add(className);
        });
        return svgEl.outerHTML;
    }

    const defaultDollarBillSvgMarkup = buildDefaultAvatarSvgMarkup([]);
    const defaultDockDollarSvgMarkup = buildDefaultAvatarSvgMarkup(["dock-default-avatar-dollar"]);

    const modalController = window.SpendlyMotion && typeof window.SpendlyMotion.createModalController === "function"
        ? window.SpendlyMotion.createModalController(modalEl)
        : null;

    const savedState = {
        name: displayNameEl ? displayNameEl.textContent.trim() : nameInput.value.trim(),
        email: displayEmailEl ? displayEmailEl.textContent.trim() : emailInput.value.trim(),
        initials: headerAvatarInitials ? headerAvatarInitials.textContent.trim() : "S",
        avatarUrl: headerAvatarImg && !headerAvatarImg.hidden
            ? (headerAvatarImg.getAttribute("src") || "").trim() || null
            : null
    };

    const draftState = {
        pendingBlob: null,
        pendingObjectUrl: null,
        pendingRemove: false,
        saving: false,
        toastTimer: null
    };

    const cropState = {
        active: false,
        image: null,
        sourceObjectUrl: null,
        baseScale: 1,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        dragging: false,
        pointerId: null,
        dragStartX: 0,
        dragStartY: 0,
        startOffsetX: 0,
        startOffsetY: 0
    };

    function computeInitials(name) {
        const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) return "S";
        if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
        return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
    }

    function showError(message) {
        if (!errorBox) return;
        errorBox.textContent = message;
        errorBox.hidden = false;
    }

    function clearError() {
        if (!errorBox) return;
        errorBox.textContent = "";
        errorBox.hidden = true;
    }

    function showToast(message) {
        if (window.SpendlyToast && typeof window.SpendlyToast.success === "function") {
            window.SpendlyToast.success(message, { title: "Profile saved" });
        }
        if (!statusToastEl) return;
        statusToastEl.hidden = true;
    }

    function triggerPulse(el, className) {
        if (!el) return;
        el.classList.remove(className);
        void el.offsetWidth;
        el.classList.add(className);
        window.setTimeout(function () {
            el.classList.remove(className);
        }, 900);
    }

    function revokePendingUrl() {
        if (draftState.pendingObjectUrl) {
            URL.revokeObjectURL(draftState.pendingObjectUrl);
            draftState.pendingObjectUrl = null;
        }
    }

    function revokeCropSourceUrl() {
        if (cropState.sourceObjectUrl) {
            URL.revokeObjectURL(cropState.sourceObjectUrl);
            cropState.sourceObjectUrl = null;
        }
    }

    function resetCropper() {
        revokeCropSourceUrl();
        cropState.active = false;
        cropState.image = null;
        cropState.baseScale = 1;
        cropState.zoom = 1;
        cropState.offsetX = 0;
        cropState.offsetY = 0;
        cropState.dragging = false;
        cropState.pointerId = null;

        if (cropStage) {
            cropStage.classList.remove("is-dragging");
        }
        if (livePreviewCanvas) {
            livePreviewCanvas.hidden = true;
        }
        if (cropperBox) {
            cropperBox.classList.remove("is-open");
            cropperBox.hidden = true;
        }
        if (zoomSlider) {
            zoomSlider.value = "1";
        }
        if (zoomReadout) {
            zoomReadout.textContent = "1.0x";
        }
        if (fileInput) {
            fileInput.value = "";
        }
    }

    function setPreviewAvatar(srcUrl, initials, animatePop) {
        const displayInitials = initials || computeInitials(nameInput.value);
        if (livePreviewCanvas) {
            livePreviewCanvas.hidden = true;
        }
        if (previewInitials) {
            previewInitials.textContent = displayInitials;
        }
        if (previewImg && previewInitials) {
            if (srcUrl) {
                previewImg.src = srcUrl;
                previewImg.alt = nameInput.value.trim() || savedState.name;
                previewImg.hidden = false;
                previewInitials.hidden = true;
            } else {
                previewImg.removeAttribute("src");
                previewImg.hidden = true;
                previewInitials.hidden = false;
            }
        }
        if (previewDefault) {
            previewDefault.hidden = Boolean(srcUrl);
        }
        if (removeAvatarBtn) {
            removeAvatarBtn.hidden = !srcUrl;
        }
        if (animatePop && previewWrap) {
            triggerPulse(previewWrap, "is-avatar-updated");
        }
    }

    function syncModalToSaved() {
        clearError();
        revokePendingUrl();
        resetCropper();
        draftState.pendingBlob = null;
        draftState.pendingRemove = false;

        nameInput.value = savedState.name;
        emailInput.value = savedState.email;
        setPreviewAvatar(savedState.avatarUrl, savedState.initials);
    }

    function openProfileModal(focusTarget) {
        syncModalToSaved();
        if (modalController) {
            modalController.open();
        } else {
            modalEl.classList.add("is-open");
            modalEl.setAttribute("aria-hidden", "false");
        }
        window.requestAnimationFrame(function () {
            if (focusTarget === "avatar" && chooseAvatarBtn) {
                chooseAvatarBtn.focus();
            } else {
                nameInput.focus();
                nameInput.select();
            }
        });
    }

    function closeProfileModal() {
        if (modalController) {
            modalController.close();
        } else {
            modalEl.classList.remove("is-open");
            modalEl.setAttribute("aria-hidden", "true");
        }
        syncModalToSaved();
    }

    function clampOffsets() {
        if (!cropState.image) return;
        const scale = cropState.baseScale * cropState.zoom;
        const drawW = cropState.image.naturalWidth * scale;
        const drawH = cropState.image.naturalHeight * scale;
        const maxOffsetX = Math.max(0, (drawW - CROP_DIAMETER) / 2);
        const maxOffsetY = Math.max(0, (drawH - CROP_DIAMETER) / 2);

        cropState.offsetX = Math.max(-maxOffsetX, Math.min(maxOffsetX, cropState.offsetX));
        cropState.offsetY = Math.max(-maxOffsetY, Math.min(maxOffsetY, cropState.offsetY));
    }

    function renderLiveAvatarPreview() {
        if (!livePreviewCanvas || !cropState.active || !cropState.image) return;
        const ctx = livePreviewCanvas.getContext("2d");
        if (!ctx) return;

        const size = 72;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const pxSize = Math.round(size * dpr);
        if (livePreviewCanvas.width !== pxSize || livePreviewCanvas.height !== pxSize) {
            livePreviewCanvas.width = pxSize;
            livePreviewCanvas.height = pxSize;
        }

        const ratio = size / CROP_DIAMETER;
        const scale = cropState.baseScale * cropState.zoom;
        const drawW = cropState.image.naturalWidth * scale * ratio;
        const drawH = cropState.image.naturalHeight * scale * ratio;
        const drawX = size / 2 + cropState.offsetX * ratio - drawW / 2;
        const drawY = size / 2 + cropState.offsetY * ratio - drawH / 2;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(cropState.image, drawX, drawY, drawW, drawH);

        livePreviewCanvas.hidden = false;
        if (previewImg) previewImg.hidden = true;
        if (previewInitials) previewInitials.hidden = true;
    }

    function renderCropCanvas() {
        if (!cropCanvas || !cropState.active || !cropState.image) return;
        const ctx = cropCanvas.getContext("2d");
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetSize = Math.round(STAGE_SIZE * dpr);
        if (cropCanvas.width !== targetSize || cropCanvas.height !== targetSize) {
            cropCanvas.width = targetSize;
            cropCanvas.height = targetSize;
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, STAGE_SIZE, STAGE_SIZE);
        ctx.fillStyle = "rgb(235, 238, 244)";
        ctx.fillRect(0, 0, STAGE_SIZE, STAGE_SIZE);

        clampOffsets();
        const scale = cropState.baseScale * cropState.zoom;
        const drawW = cropState.image.naturalWidth * scale;
        const drawH = cropState.image.naturalHeight * scale;
        const drawX = STAGE_SIZE / 2 + cropState.offsetX - drawW / 2;
        const drawY = STAGE_SIZE / 2 + cropState.offsetY - drawH / 2;

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(cropState.image, drawX, drawY, drawW, drawH);

        renderLiveAvatarPreview();
    }

    function setZoom(nextZoom) {
        const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(nextZoom) || MIN_ZOOM));
        cropState.zoom = clamped;
        if (zoomSlider) {
            zoomSlider.value = clamped.toFixed(2);
            try {
                zoomSlider.dispatchEvent(new Event("spendly:range-sync"));
            } catch (_err) {
                /* Optional sync event in restricted environments */
            }
        }
        if (zoomReadout) {
            zoomReadout.textContent = clamped.toFixed(1) + "x";
        }
        clampOffsets();
        renderCropCanvas();
    }

    function exportCroppedBlob() {
        return new Promise(function (resolve, reject) {
            if (!cropState.image) {
                reject(new Error("No image loaded for cropping."));
                return;
            }
            clampOffsets();

            const outCanvas = document.createElement("canvas");
            outCanvas.width = EXPORT_SIZE;
            outCanvas.height = EXPORT_SIZE;
            const ctx = outCanvas.getContext("2d");
            if (!ctx) {
                reject(new Error("Canvas rendering is unavailable."));
                return;
            }

            const ratio = EXPORT_SIZE / CROP_DIAMETER;
            const scale = cropState.baseScale * cropState.zoom;
            const drawW = cropState.image.naturalWidth * scale * ratio;
            const drawH = cropState.image.naturalHeight * scale * ratio;
            const outX = EXPORT_SIZE / 2 + cropState.offsetX * ratio - drawW / 2;
            const outY = EXPORT_SIZE / 2 + cropState.offsetY * ratio - drawH / 2;

            ctx.fillStyle = "rgb(245, 246, 249)";
            ctx.fillRect(0, 0, EXPORT_SIZE, EXPORT_SIZE);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(cropState.image, outX, outY, drawW, drawH);

            outCanvas.toBlob(function (pngBlob) {
                if (!pngBlob) {
                    reject(new Error("Failed to export cropped image."));
                    return;
                }
                if (pngBlob.size <= MAX_AVATAR_BYTES) {
                    resolve(pngBlob);
                    return;
                }
                outCanvas.toBlob(function (jpgBlob) {
                    if (!jpgBlob || jpgBlob.size > MAX_AVATAR_BYTES) {
                        reject(new Error("Cropped image exceeds 5 MB. Please choose a smaller photo."));
                        return;
                    }
                    resolve(jpgBlob);
                }, "image/jpeg", 0.9);
            }, "image/png");
        });
    }

    function validateSelectedFile(file) {
        if (!file) {
            return "No image file selected.";
        }
        if (file.size > MAX_AVATAR_BYTES) {
            return "Profile picture must be 5 MB or smaller.";
        }
        const mimeOk = file.type && ALLOWED_MIME_TYPES.has(file.type.toLowerCase());
        const extOk = file.name && ALLOWED_EXT_RE.test(file.name);
        if (!mimeOk && !extOk) {
            return "Please upload a JPEG, PNG, or WebP image.";
        }
        return "";
    }

    function loadFileIntoCropper(file) {
        clearError();
        const err = validateSelectedFile(file);
        if (err) {
            showError(err);
            if (fileInput) fileInput.value = "";
            return;
        }

        const objectUrl = URL.createObjectURL(file);
        const img = new Image();

        img.onload = function () {
            if (!img.naturalWidth || !img.naturalHeight) {
                URL.revokeObjectURL(objectUrl);
                showError("The selected image file is empty or unreadable.");
                return;
            }

            revokeCropSourceUrl();
            cropState.sourceObjectUrl = objectUrl;
            cropState.image = img;
            cropState.active = true;
            cropState.baseScale = Math.max(
                CROP_DIAMETER / img.naturalWidth,
                CROP_DIAMETER / img.naturalHeight
            );
            cropState.zoom = 1;
            cropState.offsetX = 0;
            cropState.offsetY = 0;

            if (zoomSlider) zoomSlider.value = "1";
            if (zoomReadout) zoomReadout.textContent = "1.0x";
            if (cropperBox) {
                cropperBox.hidden = false;
                window.requestAnimationFrame(function () {
                    cropperBox.classList.add("is-open");
                });
            }
            renderCropCanvas();
        };

        img.onerror = function () {
            URL.revokeObjectURL(objectUrl);
            showError("Could not decode that image. Please select a valid JPEG, PNG, or WebP file.");
            if (fileInput) fileInput.value = "";
        };

        img.src = objectUrl;
    }

    function updateNavAvatar(avatarUrl, name, initials, email) {
        if (navUserNameEl) {
            navUserNameEl.textContent = name;
        }
        if (navDropdownNameEl) {
            navDropdownNameEl.textContent = name;
        }
        if (navDropdownEmailEl && email) {
            navDropdownEmailEl.textContent = email;
        }
        if (navUserAvatarEl) {
            while (navUserAvatarEl.firstChild) {
                navUserAvatarEl.removeChild(navUserAvatarEl.firstChild);
            }
            navUserAvatarEl.classList.toggle("nav-user-avatar--default", !avatarUrl);
            if (avatarUrl) {
                const img = document.createElement("img");
                img.src = avatarUrl;
                img.alt = name;
                img.className = "nav-user-avatar-img";
                navUserAvatarEl.appendChild(img);
            } else {
                const span = document.createElement("span");
                span.className = "nav-user-avatar-initials";
                span.textContent = initials;
                navUserAvatarEl.appendChild(span);
                const defaultIcon = document.createElement("span");
                defaultIcon.className = "nav-user-avatar-default";
                defaultIcon.innerHTML = defaultDollarBillSvgMarkup;
                navUserAvatarEl.appendChild(defaultIcon);
            }
        }
        if (dockProfileIconEl) {
            while (dockProfileIconEl.firstChild) {
                dockProfileIconEl.removeChild(dockProfileIconEl.firstChild);
            }
            if (avatarUrl) {
                const dockImg = document.createElement("img");
                dockImg.src = avatarUrl;
                dockImg.alt = "";
                dockImg.className = "dock-user-avatar-img";
                dockProfileIconEl.appendChild(dockImg);
            } else {
                dockProfileIconEl.innerHTML = defaultDockDollarSvgMarkup;
            }
        }
        if (window.SpendlyLiquidNav && typeof window.SpendlyLiquidNav.refreshLens === "function") {
            window.SpendlyLiquidNav.refreshLens();
        }
    }

    function applySavedStateToPage(nextName, nextEmail, nextAvatarUrl, nextInitials) {
        const nameChanged = savedState.name !== nextName;
        const emailChanged = savedState.email !== nextEmail;
        const avatarChanged = savedState.avatarUrl !== nextAvatarUrl;

        savedState.name = nextName;
        savedState.email = nextEmail;
        savedState.avatarUrl = nextAvatarUrl;
        savedState.initials = nextInitials;

        if (displayNameEl) displayNameEl.textContent = nextName;
        if (displayEmailEl) displayEmailEl.textContent = nextEmail;
        if (infoFullNameEl) infoFullNameEl.textContent = nextName;
        if (infoEmailEl) infoEmailEl.textContent = nextEmail;
        if (infoPhotoStatusEl) {
            infoPhotoStatusEl.textContent = nextAvatarUrl ? "Custom photo" : "Default banknote";
        }

        if (nameChanged) {
            triggerPulse(displayNameEl, "is-just-updated");
            triggerPulse(infoFullNameEl, "is-just-updated");
        }
        if (emailChanged) {
            triggerPulse(displayEmailEl, "is-just-updated");
            triggerPulse(infoEmailEl, "is-just-updated");
        }
        if (avatarChanged) {
            triggerPulse(infoPhotoStatusEl, "is-just-updated");
            triggerPulse(document.getElementById("profileHeaderAvatar"), "is-avatar-updated");
            triggerPulse(navUserAvatarEl, "is-avatar-updated");
        }

        if (headerAvatarImg && headerAvatarInitials) {
            headerAvatarInitials.textContent = nextInitials;
            if (nextAvatarUrl) {
                headerAvatarImg.src = nextAvatarUrl;
                headerAvatarImg.alt = nextName;
                headerAvatarImg.hidden = false;
                headerAvatarInitials.hidden = true;
            } else {
                headerAvatarImg.removeAttribute("src");
                headerAvatarImg.hidden = true;
                headerAvatarInitials.hidden = false;
            }
        }
        if (headerAvatarDefault) {
            headerAvatarDefault.hidden = Boolean(nextAvatarUrl);
        }

        updateNavAvatar(nextAvatarUrl, nextName, nextInitials, nextEmail);
    }

    /* Trigger bindings */
    if (openBtn) {
        openBtn.addEventListener("click", function () {
            openProfileModal("name");
        });
    }

    if (openInfoBtn) {
        openInfoBtn.addEventListener("click", function () {
            openProfileModal("name");
        });
    }

    if (changePhotoQuickBtn) {
        changePhotoQuickBtn.addEventListener("click", function () {
            openProfileModal("avatar");
        });
    }

    if (avatarTriggerBtn) {
        avatarTriggerBtn.addEventListener("click", function () {
            openProfileModal("avatar");
        });
    }

    modalEl.querySelectorAll("[data-modal-close]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            closeProfileModal();
        });
    });

    modalEl.addEventListener("click", function (event) {
        if (event.target === modalEl) {
            closeProfileModal();
        }
    });

    /* Keep live initials preview responsive while typing a new name if no custom image is shown */
    nameInput.addEventListener("input", function () {
        if (!previewImg || previewImg.hidden) {
            setPreviewAvatar(null, computeInitials(nameInput.value));
        }
    });

    /* Upload & Drag-and-drop */
    if (chooseAvatarBtn && fileInput) {
        chooseAvatarBtn.addEventListener("click", function () {
            fileInput.click();
        });
    }

    if (fileInput) {
        fileInput.addEventListener("change", function () {
            const file = fileInput.files && fileInput.files[0];
            if (file) {
                loadFileIntoCropper(file);
            }
        });
    }

    if (dropZone) {
        ["dragenter", "dragover"].forEach(function (evtName) {
            dropZone.addEventListener(evtName, function (event) {
                event.preventDefault();
                event.stopPropagation();
                dropZone.classList.add("is-dragover");
            });
        });

        ["dragleave", "drop"].forEach(function (evtName) {
            dropZone.addEventListener(evtName, function (event) {
                event.preventDefault();
                event.stopPropagation();
                dropZone.classList.remove("is-dragover");
            });
        });

        dropZone.addEventListener("drop", function (event) {
            const dt = event.dataTransfer;
            const file = dt && dt.files && dt.files[0];
            if (file) {
                loadFileIntoCropper(file);
            }
        });
    }

    if (removeAvatarBtn) {
        removeAvatarBtn.addEventListener("click", function () {
            clearError();
            resetCropper();
            revokePendingUrl();
            draftState.pendingBlob = null;
            draftState.pendingRemove = true;
            setPreviewAvatar(null, computeInitials(nameInput.value));
        });
    }

    /* Interactive Cropper Controls */
    if (cropStage) {
        cropStage.addEventListener("pointerdown", function (event) {
            if (!cropState.active) return;
            event.preventDefault();
            cropState.dragging = true;
            cropState.pointerId = event.pointerId;
            cropState.dragStartX = event.clientX;
            cropState.dragStartY = event.clientY;
            cropState.startOffsetX = cropState.offsetX;
            cropState.startOffsetY = cropState.offsetY;
            cropStage.classList.add("is-dragging");
            if (typeof cropStage.setPointerCapture === "function") {
                try {
                    cropStage.setPointerCapture(event.pointerId);
                } catch (_err) {
                    /* Pointer capture optional in synthetic events */
                }
            }
        });

        cropStage.addEventListener("pointermove", function (event) {
            if (!cropState.dragging || event.pointerId !== cropState.pointerId) return;
            const dx = event.clientX - cropState.dragStartX;
            const dy = event.clientY - cropState.dragStartY;
            cropState.offsetX = cropState.startOffsetX + dx;
            cropState.offsetY = cropState.startOffsetY + dy;
            clampOffsets();
            renderCropCanvas();
        });

        function stopCropDrag(event) {
            if (!cropState.dragging) return;
            if (event && event.pointerId !== undefined && event.pointerId !== cropState.pointerId) return;
            if (typeof cropStage.releasePointerCapture === "function" && cropState.pointerId !== null) {
                try {
                    if (cropStage.hasPointerCapture && cropStage.hasPointerCapture(cropState.pointerId)) {
                        cropStage.releasePointerCapture(cropState.pointerId);
                    }
                } catch (_err) {
                    /* Ignore */
                }
            }
            cropState.dragging = false;
            cropState.pointerId = null;
            cropStage.classList.remove("is-dragging");
        }

        cropStage.addEventListener("pointerup", stopCropDrag);
        cropStage.addEventListener("pointercancel", stopCropDrag);
        cropStage.addEventListener("lostpointercapture", stopCropDrag);

        cropStage.addEventListener("wheel", function (event) {
            if (!cropState.active) return;
            event.preventDefault();
            const delta = event.deltaY < 0 ? 0.12 : -0.12;
            setZoom(cropState.zoom + delta);
        }, { passive: false });

        cropStage.addEventListener("dblclick", function () {
            if (!cropState.active) return;
            cropState.offsetX = 0;
            cropState.offsetY = 0;
            setZoom(1);
        });

        cropStage.addEventListener("keydown", function (event) {
            if (!cropState.active) return;
            const step = event.shiftKey ? 12 : 4;
            if (event.key === "ArrowLeft") {
                event.preventDefault();
                cropState.offsetX -= step;
                renderCropCanvas();
            } else if (event.key === "ArrowRight") {
                event.preventDefault();
                cropState.offsetX += step;
                renderCropCanvas();
            } else if (event.key === "ArrowUp") {
                event.preventDefault();
                cropState.offsetY -= step;
                renderCropCanvas();
            } else if (event.key === "ArrowDown") {
                event.preventDefault();
                cropState.offsetY += step;
                renderCropCanvas();
            }
        });
    }

    if (resetCropBtn) {
        resetCropBtn.addEventListener("click", function () {
            if (!cropState.active) return;
            cropState.offsetX = 0;
            cropState.offsetY = 0;
            setZoom(1);
        });
    }

    if (zoomSlider) {
        zoomSlider.addEventListener("input", function () {
            setZoom(parseFloat(zoomSlider.value));
        });
    }

    if (zoomOutBtn) {
        zoomOutBtn.addEventListener("click", function () {
            setZoom(cropState.zoom - ZOOM_STEP);
        });
    }

    if (zoomInBtn) {
        zoomInBtn.addEventListener("click", function () {
            setZoom(cropState.zoom + ZOOM_STEP);
        });
    }

    if (cancelCropBtn) {
        cancelCropBtn.addEventListener("click", function () {
            resetCropper();
            setPreviewAvatar(
                draftState.pendingObjectUrl || (draftState.pendingRemove ? null : savedState.avatarUrl),
                computeInitials(nameInput.value),
                false
            );
        });
    }

    if (applyCropBtn) {
        applyCropBtn.addEventListener("click", async function () {
            clearError();
            try {
                const blob = await exportCroppedBlob();
                revokePendingUrl();
                draftState.pendingBlob = blob;
                draftState.pendingRemove = false;
                draftState.pendingObjectUrl = URL.createObjectURL(blob);
                resetCropper();
                setPreviewAvatar(draftState.pendingObjectUrl, computeInitials(nameInput.value), true);
            } catch (err) {
                showError(err && err.message ? err.message : "Could not crop image.");
            }
        });
    }

    /* Form Submission & Field Validation */
    [nameInput, emailInput].forEach(function (fieldEl) {
        if (!fieldEl) return;
        fieldEl.addEventListener("input", function () {
            fieldEl.classList.remove("is-invalid");
            clearError();
        });
    });

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (draftState.saving) return;
        clearError();
        if (nameInput) nameInput.classList.remove("is-invalid");
        if (emailInput) emailInput.classList.remove("is-invalid");

        const nextName = nameInput.value.trim();
        const nextEmail = emailInput.value.trim().toLowerCase();

        if (!nextName) {
            if (nameInput) nameInput.classList.add("is-invalid");
            showError("Full name is required.");
            nameInput.focus();
            return;
        }
        if (!nextEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nextEmail)) {
            if (emailInput) emailInput.classList.add("is-invalid");
            showError("Please enter a valid email address.");
            emailInput.focus();
            return;
        }

        draftState.saving = true;
        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.classList.add("is-loading");
            saveBtn.textContent = "Saving...";
        }

        try {
            let uploadBlob = draftState.pendingBlob;
            let shouldRemove = draftState.pendingRemove;

            if (cropState.active && cropState.image) {
                uploadBlob = await exportCroppedBlob();
                shouldRemove = false;
            }

            if ((uploadBlob || shouldRemove) && previewWrap) {
                previewWrap.classList.add("is-uploading");
            }

            let resolvedName = savedState.name;
            let resolvedEmail = savedState.email;
            let resolvedInitials = computeInitials(nextName);
            let resolvedAvatarUrl = savedState.avatarUrl;

            const detailsChanged = nextName !== savedState.name || nextEmail !== savedState.email;
            if (detailsChanged) {
                const profileRes = await fetch("/api/profile", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ name: nextName, email: nextEmail })
                });
                const profilePayload = await profileRes.json();
                if (!profileRes.ok) {
                    throw new Error(profilePayload.error || "Could not update profile details.");
                }
                resolvedName = profilePayload.user.name;
                resolvedEmail = profilePayload.user.email;
                resolvedInitials = profilePayload.user.initials || computeInitials(resolvedName);
                resolvedAvatarUrl = profilePayload.user.avatar_url || null;
                applySavedStateToPage(resolvedName, resolvedEmail, resolvedAvatarUrl, resolvedInitials);
            }

            if (uploadBlob) {
                const formData = new FormData();
                const ext = uploadBlob.type === "image/jpeg" ? "jpg" : "png";
                formData.append("avatar", uploadBlob, "avatar." + ext);
                const avatarRes = await fetch("/api/profile/avatar", {
                    method: "POST",
                    body: formData
                });
                const avatarPayload = await avatarRes.json();
                if (!avatarRes.ok) {
                    throw new Error(avatarPayload.error || "Could not upload profile picture.");
                }
                resolvedAvatarUrl = avatarPayload.avatar_url || null;
                resolvedInitials = avatarPayload.initials || resolvedInitials;
            } else if (shouldRemove && savedState.avatarUrl) {
                const delRes = await fetch("/api/profile/avatar", { method: "DELETE" });
                const delPayload = await delRes.json();
                if (!delRes.ok) {
                    throw new Error(delPayload.error || "Could not remove profile picture.");
                }
                resolvedAvatarUrl = null;
                resolvedInitials = delPayload.initials || resolvedInitials;
            }

            const toastMsg = uploadBlob
                ? "Profile and photo updated."
                : (shouldRemove && savedState.avatarUrl ? "Profile photo removed." : "Profile details updated.");
            applySavedStateToPage(resolvedName, resolvedEmail, resolvedAvatarUrl, resolvedInitials);
            closeProfileModal();
            showToast(toastMsg);
        } catch (err) {
            showError(err && err.message ? err.message : "Could not save profile changes.");
        } finally {
            draftState.saving = false;
            if (previewWrap) {
                previewWrap.classList.remove("is-uploading");
            }
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.classList.remove("is-loading");
                saveBtn.textContent = "Save Changes";
            }
        }
    });

    /* -------------------------------------------------------------- */
    /* Account Security: Change Password Form                         */
    /* -------------------------------------------------------------- */

    const pwForm = document.getElementById("changePasswordForm");
    const pwErrorBox = document.getElementById("changePasswordError");
    const pwCurrentInput = document.getElementById("currentPasswordInput");
    const pwNewInput = document.getElementById("newPasswordInput");
    const pwConfirmInput = document.getElementById("confirmPasswordInput");
    const pwSubmitBtn = document.getElementById("changePasswordSubmitBtn");

    function setPwError(msg) {
        if (!pwErrorBox) return;
        pwErrorBox.textContent = msg;
        pwErrorBox.hidden = false;
    }

    function clearPwError() {
        if (!pwErrorBox) return;
        pwErrorBox.hidden = true;
        pwErrorBox.textContent = "";
    }

    if (pwForm) {
        [pwCurrentInput, pwNewInput, pwConfirmInput].forEach(function (inp) {
            if (!inp) return;
            inp.addEventListener("input", clearPwError);
        });

        pwForm.addEventListener("submit", async function (event) {
            event.preventDefault();
            clearPwError();

            const cur = pwCurrentInput ? pwCurrentInput.value : "";
            const next = pwNewInput ? pwNewInput.value : "";
            const confirm = pwConfirmInput ? pwConfirmInput.value : "";

            if (!cur) {
                setPwError("Please enter your current password.");
                if (pwCurrentInput) pwCurrentInput.focus();
                return;
            }
            if (next.length < 8 || !next.trim()) {
                setPwError("New password must be at least 8 characters long.");
                if (pwNewInput) pwNewInput.focus();
                return;
            }
            if (next !== confirm) {
                setPwError("New passwords do not match.");
                if (pwConfirmInput) pwConfirmInput.focus();
                return;
            }

            if (pwSubmitBtn) {
                pwSubmitBtn.disabled = true;
                pwSubmitBtn.textContent = "Updating...";
            }

            try {
                const res = await fetch("/api/profile/password", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Accept: "application/json" },
                    body: JSON.stringify({
                        current_password: cur,
                        new_password: next,
                        confirm_password: confirm
                    })
                });
                const payload = await res.json();
                if (!res.ok) {
                    throw new Error(payload.error || "Could not update password.");
                }
                pwForm.reset();
                showToast("Password updated successfully.");
            } catch (err) {
                setPwError(err && err.message ? err.message : "Could not update password.");
            } finally {
                if (pwSubmitBtn) {
                    pwSubmitBtn.disabled = false;
                    pwSubmitBtn.textContent = "Update Password";
                }
            }
        });
    }

    /* -------------------------------------------------------------- */
    /* Account Management: Permanent Account Deletion                 */
    /* -------------------------------------------------------------- */

    const deleteModalEl = document.getElementById("deleteAccountModal");
    const openDeleteBtn = document.getElementById("openDeleteAccountBtn");
    const deleteForm = document.getElementById("deleteAccountForm");
    const deleteErrorBox = document.getElementById("deleteAccountError");
    const deletePasswordInput = document.getElementById("deleteAccountPasswordInput");
    const confirmDeleteBtn = document.getElementById("confirmDeleteAccountBtn");

    const deleteController = deleteModalEl && window.SpendlyMotion && typeof window.SpendlyMotion.createModalController === "function"
        ? window.SpendlyMotion.createModalController(deleteModalEl, {
            onClose: function () {
                if (deleteErrorBox) {
                    deleteErrorBox.hidden = true;
                    deleteErrorBox.textContent = "";
                }
                if (deletePasswordInput) deletePasswordInput.value = "";
            }
        })
        : null;

    if (openDeleteBtn && deleteController) {
        openDeleteBtn.addEventListener("click", function () {
            deleteController.open();
        });
    }

    if (deleteForm) {
        deleteForm.addEventListener("submit", async function (event) {
            event.preventDefault();
            if (deleteErrorBox) {
                deleteErrorBox.hidden = true;
                deleteErrorBox.textContent = "";
            }

            const pwd = deletePasswordInput ? deletePasswordInput.value : "";
            if (!pwd) {
                if (deleteErrorBox) {
                    deleteErrorBox.textContent = "Please enter your password to confirm deletion.";
                    deleteErrorBox.hidden = false;
                }
                if (deletePasswordInput) deletePasswordInput.focus();
                return;
            }

            if (confirmDeleteBtn) {
                confirmDeleteBtn.disabled = true;
                confirmDeleteBtn.textContent = "Deleting...";
            }

            try {
                const res = await fetch("/api/profile/delete", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Accept: "application/json" },
                    body: JSON.stringify({ password: pwd })
                });
                const payload = await res.json();
                if (!res.ok) {
                    throw new Error(payload.error || "Could not delete account.");
                }
                window.location.href = (payload && payload.redirect) || "/login";
            } catch (err) {
                if (deleteErrorBox) {
                    deleteErrorBox.textContent = err && err.message ? err.message : "Could not delete account.";
                    deleteErrorBox.hidden = false;
                }
                if (confirmDeleteBtn) {
                    confirmDeleteBtn.disabled = false;
                    confirmDeleteBtn.textContent = "Delete Permanently";
                }
            }
        });
    }
})();
