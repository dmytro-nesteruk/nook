// Точка входу смуги міні-вікна (див. main/mini-window.ts).
import { mount } from 'svelte'
import Mini from './Mini.svelte'
import './settings.css'

mount(Mini, { target: document.getElementById('app')! })
