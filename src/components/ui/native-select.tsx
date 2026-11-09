/**
 * The select of every screen. It used to be the browser's own select element; it is now the Dropdown
 * (D108) with the same way of writing it (<option> children, value, onChange(e.target.value)), so
 * a screen does not need to change to get the smooth list, the search box and the phone sheet.
 */
export { Dropdown as NativeSelect } from './dropdown';
