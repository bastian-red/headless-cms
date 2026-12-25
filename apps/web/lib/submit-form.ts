import { startTransition, type FormEvent } from 'react';

/**
 * An `onSubmit` that runs a form action without resetting the form.
 *
 * React 19 resets a form once its `action` finishes, and it cannot tell a saved
 * form from one that came back with an error. The browser then puts selects,
 * checkboxes and plain fields back to what the page first showed: a refused save
 * unticked the new tags, and saving again would have dropped them. Preventing the
 * default and running the action in a transition skips the reset, and `pending`
 * still reports it.
 *
 * Use it next to `action={formAction}`, not instead of it: `action` is what submits
 * the form before the page has hydrated.
 */
export function keepFields(formAction: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // The submitter too: a form can have several buttons, told apart by their value.
    const { submitter } = event.nativeEvent as SubmitEvent;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => formAction(data));
  };
}
