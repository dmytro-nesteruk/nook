import { mount } from 'svelte'

import App from './App.svelte'
import './app.css'
import './glass.css'
import './scrollbar.css'

mount(App, { target: document.getElementById('app')! })
