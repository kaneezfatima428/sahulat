import Swal from 'sweetalert2';

const baseTheme = {
  background: '#FFFFFF',
  color: '#183437',
  confirmButtonColor: '#0F766E',
  cancelButtonColor: '#64748B',
  customClass: {
    popup: 'border border-teal-500/25 rounded-2xl shadow-2xl',
    title: 'text-slate-900 font-bold',
    htmlContainer: 'text-slate-600 text-sm'
  }
};

export const toastSuccess = (title, text = '') =>
  Swal.fire({
    ...baseTheme,
    toast: true,
    position: 'top-end',
    icon: 'success',
    title,
    text,
    showConfirmButton: false,
    timer: 3200,
    timerProgressBar: true
  });

export const toastError = (title, text = '') =>
  Swal.fire({
    ...baseTheme,
    toast: true,
    position: 'top-end',
    icon: 'error',
    title,
    text,
    showConfirmButton: false,
    timer: 4000,
    timerProgressBar: true
  });

export const confirmAction = async ({
  title,
  text,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  icon = 'question',
  danger = false
}) => {
  const result = await Swal.fire({
    ...baseTheme,
    icon,
    title,
    text,
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: cancelText,
    confirmButtonColor: danger ? '#F43F5E' : '#0D9488'
  });
  return result.isConfirmed;
};

export const promptInput = async ({
  title,
  inputLabel,
  placeholder = '',
  confirmText = 'Submit',
  requiredMessage = 'This field is required',
  allowEmpty = false
}) => {
  const result = await Swal.fire({
    ...baseTheme,
    title,
    input: 'textarea',
    inputLabel,
    inputPlaceholder: placeholder,
    showCancelButton: true,
    confirmButtonText: confirmText,
    confirmButtonColor: '#F43F5E',
    inputValidator: (value) => {
      if (!allowEmpty && (!value || !value.trim())) return requiredMessage;
      return null;
    }
  });
  return result.isConfirmed ? result.value.trim() : null;
};
