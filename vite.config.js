import { defineConfig } from 'vite';
import laravel from 'laravel-vite-plugin';
import react from '@vitejs/plugin-react';

export default defineConfig({
    plugins: [
        laravel({
            // app.jsx imports the css and fonts itself
            input: ['resources/js/app.jsx'],
            refresh: true,
        }),
        react(),
    ],
});
