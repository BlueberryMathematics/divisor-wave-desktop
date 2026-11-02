import { defineDemo } from "../gallery/types";
import { Field, FieldDescription, FieldError, FieldLabel } from "./field";
import { Input, Textarea } from "./input";

export default defineDemo({
  name: "Field",
  description:
    "Groups a label, a control, a hint and an error, and wires their ids and aria attributes. Validates on blur using the browser's checks; 'required' only fires once the user has edited the field.",
  category: "Inputs",
  examples: [
    {
      title: "Label and description",
      render: () => (
        <Field className="w-full max-w-xs">
          <FieldLabel>Project name</FieldLabel>
          <Input placeholder="my-app" />
          <FieldDescription>Lowercase letters, numbers and dashes.</FieldDescription>
        </Field>
      ),
    },
    {
      title: "Validation (type, then leave the field)",
      render: () => (
        <Field className="w-full max-w-xs">
          <FieldLabel>Email</FieldLabel>
          <Input type="email" required placeholder="you@example.com" />
          <FieldError match="valueMissing">Email is required.</FieldError>
          <FieldError match="typeMismatch">That doesn't look like an email.</FieldError>
        </Field>
      ),
    },
    {
      title: "Forced invalid",
      render: () => (
        <Field className="w-full max-w-xs" invalid>
          <FieldLabel>Bio</FieldLabel>
          <Textarea defaultValue="Too short" />
          <FieldError match>Write at least 20 characters.</FieldError>
        </Field>
      ),
    },
  ],
});
