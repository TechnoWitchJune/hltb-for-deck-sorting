/*
  One missing prop on @decky/ui's TextField.

  TextFieldProps extends React's `HTMLAttributes<HTMLInputElement>`, but
  `placeholder` is declared on `InputHTMLAttributes`, so it is absent from the
  type even though the component forwards unrecognised props straight to the
  <input> it renders and the attribute works. decky-frontend-lib 3.x typed it,
  which is why this only appeared on the move to @decky/ui.

  Augmented at the declaring module rather than at '@decky/ui', because
  interface merging needs the original declaration space and the package only
  re-exports this one.
*/
import type {} from '@decky/ui';

declare module '@decky/ui/dist/components/TextField' {
    interface TextFieldProps {
        placeholder?: string;
    }
}
