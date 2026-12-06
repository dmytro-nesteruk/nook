// Entry point of the mini window bar (see main/mini-window.ts).
import { mount } from 'svelte'

import Mini from './Mini.svelte'
import './scrollbar.css'
import './settings.css'

mount(Mini, { target: document.getElementById('app')! })
