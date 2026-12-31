import { type ComponentPropsWithRef, useId } from 'react'
import { Alert } from './Alert'
import { DatePicker } from './DatePicker'
import { Help } from './Help'
import styles from './Controls.module.css'

type FieldProps = {
  label: string
  hint?: string
  help?: string
  error?: string
  compact?: boolean
}

type TextProps = Omit<ComponentPropsWithRef<'input'>, 'type' | 'size'> & {
  type?: 'text' | 'email' | 'search' | 'tel' | 'url' | 'password' | 'date' | 'number'
}

type AreaProps = ComponentPropsWithRef<'textarea'>
type SelectProps = Omit<ComponentPropsWithRef<'select'>, 'multiple' | 'size'>

function Field({ label, hint, help, error, compact, ...control }: FieldProps & (
  { input: TextProps } | { select: SelectProps } | { textarea: AreaProps }
)) {
  const generatedId = useId()
  const props = 'input' in control ? control.input : 'select' in control ? control.select : control.textarea
  const id = props.id ?? generatedId
  const title = <label htmlFor={id}>{label}{props.required && <span aria-hidden="true"> *</span>}</label>
  const emptyDate = 'input' in control && control.input.type === 'date' && control.input.value === '' && !compact
  const message = error || hint
  const description = [props['aria-describedby'], message && `${id}-message`].filter(Boolean).join(' ')
  const attributes = {
    id,
    'aria-describedby': description || undefined,
    'aria-invalid': error ? true : props['aria-invalid'],
  }

  return (
    <div className={styles.field} data-field data-compact={compact || undefined}>
      {emptyDate || help ? <div className={styles.dateLabel}>
        {title}
        {help && <Help label={label}>{help}</Help>}
        {emptyDate && <span aria-hidden="true">미설정</span>}
      </div> : title}
      {'input' in control
        ? control.input.type === 'date' && typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype
          ? <DatePicker label={label} {...control.input} {...attributes} />
          : <input {...control.input} {...attributes} />
        : 'select' in control ? <select {...control.select} {...attributes} />
        : <textarea {...control.textarea} {...attributes} />}
      {error ? <Alert as="span" id={`${id}-message`}>{error}</Alert> :
        hint && <span id={`${id}-message`}>{hint}</span>}
    </div>
  )
}

export function TextField({ label, hint, help, error, compact, ...input }: FieldProps & TextProps) {
  return <Field {...{ label, hint, help, error, compact, input }} />
}

export function TextAreaField({ label, hint, help, error, compact, ...textarea }: FieldProps & AreaProps) {
  return <Field {...{ label, hint, help, error, compact, textarea }} />
}

export function SelectField({ label, hint, help, error, compact, ...select }: FieldProps & SelectProps) {
  return <Field {...{ label, hint, help, error, compact, select }} />
}
