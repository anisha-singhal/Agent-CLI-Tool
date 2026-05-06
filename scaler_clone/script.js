document.addEventListener('DOMContentLoaded', function () {
    const hamburgerMenu = document.querySelector('.hamburger-menu');
    const mainNav = document.querySelector('.main-nav');
    const navLinks = document.querySelectorAll('.main-nav a');

    // Hamburger Menu Toggle
    if (hamburgerMenu && mainNav) {
        hamburgerMenu.addEventListener('click', function () {
            mainNav.classList.toggle('active');
            // Change hamburger icon to close icon
            if (mainNav.classList.contains('active')) {
                this.setAttribute('aria-expanded', 'true');
                this.innerHTML = '&#9932;'; // Close icon
            } else {
                this.setAttribute('aria-expanded', 'false');
                this.innerHTML = '&#9776;'; // Hamburger icon
            }
        });
    }

    // Close mobile menu when a link is clicked
    navLinks.forEach(link => {
        link.addEventListener('click', function() {
            if (mainNav.classList.contains('active')) {
                mainNav.classList.remove('active');
                hamburgerMenu.setAttribute('aria-expanded', 'false');
                hamburgerMenu.innerHTML = '&#9776;'; // Reset to hamburger icon
            }
        });
    });

    // Smooth Scrolling for anchor links
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            e.preventDefault();
            const targetId = this.getAttribute('href');
            const targetElement = document.querySelector(targetId);

            if (targetElement) {
                // Calculate scroll position considering header height for sticky header
                const headerOffset = 76; // Approximate header height
                const elementPosition = targetElement.getBoundingClientRect().top;
                const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

                window.scrollTo({
                    top: offsetPosition,
                    behavior: 'smooth'
                });
            }
        });
    });

    // Intersection Observer for fade-in animations
    // Add 'fade-in' class to elements you want to animate
    const observerOptions = {
        root: null, // Use the viewport as the root
        rootMargin: '0px',
        threshold: 0.1 // Trigger when 10% of the element is visible
    };

    const observerCallback = (entries, observer) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
                // No need to unobserve if we want elements to remain visible
                // observer.unobserve(entry.target);
            }
        });
    };

    const observer = new IntersectionObserver(observerCallback, observerOptions);

    // Observe elements with the 'fade-in' class
    const fadeInElements = document.querySelectorAll('.fade-in');
    fadeInElements.forEach(el => {
        // Ensure the element is hidden initially via CSS (.fade-in class)
        observer.observe(el);
    });

    // Observe sections for fade-in effect. Add a 'fade-in' class to sections in HTML if desired.
    const sections = document.querySelectorAll('section');
    sections.forEach(section => {
        // Optionally add fade-in to specific sections, e.g., features, programs, testimonials
        if (section.classList.contains('features-section') || 
            section.classList.contains('programs-section') || 
            section.classList.contains('testimonials-section')) {
            section.classList.add('fade-in'); // Add class to trigger observer
            observer.observe(section);
        }
    });
    
    // Card Hover Effect (via CSS transitions, JS not strictly needed for basic effect)
    // The CSS already includes: transition: transform 0.3s ease, box-shadow 0.3s ease; and :hover states
    // No JS needed for this specific hover effect as CSS handles it.
});

// Note: For the fade-in effect to work, you need to define the '.fade-in' and '.visible' classes in your CSS.
// Example CSS for fade-in:
// .fade-in { opacity: 0; transform: translateY(20px); transition: opacity 0.8s ease-in-out, transform 0.8s ease-in-out; }
// .fade-in.visible { opacity: 1; transform: translateY(0); }
// Ensure these are added to style.css if not already present.
