// Точка входу вікна налаштувань (див. main/settings-window.ts).
import { mount } from 'svelte'
import Settings from './Settings.svelte'
import './settings.css'

mount(Settings, { target: document.getElementById('app')! })
