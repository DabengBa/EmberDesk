import toastr from '../compat/workspace-notifications.js';
import { t } from './i18n/runtime.ts';
import { fixToastrForDialogs } from './dialogs/popup.js';

export function configureWorkspaceToasts() {
    toastr.options = {
        positionClass: 'toast-top-center',
        closeButton: false,
        progressBar: false,
        showDuration: 250,
        hideDuration: 250,
        timeOut: 4000,
        extendedTimeOut: 10000,
        showEasing: 'linear',
        hideEasing: 'linear',
        showMethod: 'fadeIn',
        hideMethod: 'fadeOut',
        escapeHtml: true,
        onHidden: function () {
            // If we have any dialog still open, the last "hidden" toastr will remove the toastr-container. We need to keep it alive inside the dialog though
            // so the toasts still show up inside there.
            fixToastrForDialogs();
        },
    };
    toastr.subscribe(function (args) {
        if (args.state !== 'visible') {
            return;
        }

        const container = toastr.native.getContainer(args.options, false);
        if (!container) {
            return;
        }

        // toastr has already inserted the element at this point
        const toast = args.options.newestOnTop
            ? container.firstElementChild
            : container.lastElementChild;
        if (!toast) return;

        // Meaning of "clickable":
        // Interactable unless tapToDismiss was explicitly false
        const isInteractable = args.options.tapToDismiss !== false;
        toast.classList.toggle('interactable', isInteractable);
        if (isInteractable) {
            toast.setAttribute('title', t`Tap to close`);
        } else {
            toast.removeAttribute('title');
            toast.classList.add('toast-non-interactable');
        }
    });
}
