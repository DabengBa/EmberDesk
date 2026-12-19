export function hasPendingFileAttachment(): boolean {
    const fileInput = document.getElementById('file_form_input');
    if (!(fileInput instanceof HTMLInputElement)) return false;
    return (fileInput.files?.length ?? 0) > 0;
}
