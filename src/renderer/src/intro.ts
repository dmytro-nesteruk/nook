// Entry point of the welcome / What's new screen (see main/intro.ts).
import { mount } from 'svelte'

import Intro from './Intro.svelte'
import './scrollbar.css'
import './settings.css'

mount(Intro, { target: document.getElementById('app')! })
