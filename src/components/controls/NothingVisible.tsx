import { useStrings } from '../graph-view/strings'
import './controls.css'

export function NothingVisible() {
  return <p className="gv-ctl-nothing-visible">{useStrings().nothingVisibleChips}</p>
}
