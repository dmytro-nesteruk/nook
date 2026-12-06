// Entry point of the settings window (see main/settings-window.ts).
import { mount } from 'svelte'

import Settings from './Settings.svelte'
import './scrollbar.css'
import './settings.css'

mount(Settings, { target: document.getElementById('app')! })
