
import type { Config } from "tailwindcss";

export default {
	darkMode: ["class"],
	content: [
		"./pages/**/*.{ts,tsx}",
		"./components/**/*.{ts,tsx}",
		"./app/**/*.{ts,tsx}",
		"./src/**/*.{ts,tsx}",
	],
	prefix: "",
	theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: {
				'2xl': '1400px'
			}
		},
		extend: {
			colors: {
				'crm-green': 'hsl(var(--crm-green))',
				'crm-warning': 'hsl(var(--crm-warning))',
				'crm-cool': 'hsl(var(--crm-cool))',
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				ring: 'hsl(var(--ring))',
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					foreground: 'hsl(var(--primary-foreground))'
				},
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				sidebar: {
					DEFAULT: 'hsl(var(--sidebar-background))',
					foreground: 'hsl(var(--sidebar-foreground))',
					primary: 'hsl(var(--sidebar-primary))',
					'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
					accent: 'hsl(var(--sidebar-accent))',
					'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
					border: 'hsl(var(--sidebar-border))',
					ring: 'hsl(var(--sidebar-ring))'
				},
				coral: {
					DEFAULT: 'hsl(var(--coral-500))',
					light: 'hsl(var(--coral-400))',
					dark: 'hsl(var(--coral-600))',
					primary: 'hsl(var(--coral-primary))',
					50: 'hsl(var(--coral-50))',
					100: 'hsl(var(--coral-100))',
					200: 'hsl(var(--coral-200))',
					300: 'hsl(var(--coral-300))',
					400: 'hsl(var(--coral-400))',
					500: 'hsl(var(--coral-500))',
					600: 'hsl(var(--coral-600))',
					700: 'hsl(var(--coral-700))',
				},
				bio: {
					DEFAULT: 'hsl(var(--bio-500))',
					primary: 'hsl(var(--bio-primary))',
					50: 'hsl(var(--bio-50))',
					100: 'hsl(var(--bio-100))',
					200: 'hsl(var(--bio-200))',
					300: 'hsl(var(--bio-300))',
					400: 'hsl(var(--bio-400))',
					500: 'hsl(var(--bio-500))',
					600: 'hsl(var(--bio-600))',
					700: 'hsl(var(--bio-700))',
				},
				green: {
					DEFAULT: '#5AAE61',
					light: '#6BC073',
					dark: '#4A9651',
				},
			},
			borderRadius: {
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			keyframes: {
				'accordion-down': {
					from: {
						height: '0'
					},
					to: {
						height: 'var(--radix-accordion-content-height)'
					}
				},
				'accordion-up': {
					from: {
						height: 'var(--radix-accordion-content-height)'
					},
					to: {
						height: '0'
					}
				},
				'fade-in': {
					from: { opacity: '0' },
					to: { opacity: '1' }
				},
				'pulse-light': {
					'0%, 100%': { opacity: '1' },
					'50%': { opacity: '0.7' }
				}
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out',
				'fade-in': 'fade-in 0.3s ease-out',
				'pulse-light': 'pulse-light 2s ease-in-out infinite'
			}
		}
	},
	plugins: [require("tailwindcss-animate")],
} satisfies Config;
