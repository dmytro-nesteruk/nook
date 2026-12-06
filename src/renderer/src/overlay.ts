// Entry point of the overlay above the page (see main/overlay.ts).
import { mount } from 'svelte'

import Overlay from './Overlay.svelte'
import './overlay.css'
import './scrollbar.css'

mount(Overlay, { target: document.getElementById('app')! })
