/*!
 * ShadowText
 * Copyright (c) 2011-2015 Martijn W. van der Lee
 * Licensed under the MIT.
 */
(function (root) {
    'use strict';

    var defaults = {
        axis: '', blurClose: 0, blurFar: 10, color: '#000000', distance: 10,
        easing: '', framerate: 25, hideText: false, mouseRange: 500,
        opacityClose: 1, opacityFar: 1
    };
    var instances = new WeakMap();

    function shadowtext(element, options, adapter) {
        if (instances.has(element)) return instances.get(element);

        options = Object.assign({}, defaults, options);
        var document = element.ownerDocument;
        var view = document.defaultView;
        var layer = document.createElement('span');
        var shadow = document.createElement('span');
        var original = document.createElement('span');
        layer.style.cssText = 'position:relative;display:inline-block';
        shadow.className = 'vanderlee-shadowtext-shadow';
        shadow.style.display = 'inline-block';
        shadow.setAttribute('aria-hidden', 'true');
        shadow.setAttribute('inert', '');
        original.className = 'vanderlee-shadowtext-original';
        original.style.cssText = 'position:absolute;inset:0';
        while (element.firstChild) {
            shadow.appendChild(element.firstChild.cloneNode(true));
            original.appendChild(element.firstChild);
        }
        shadow.querySelectorAll('[id]').forEach(function (node) { node.removeAttribute('id'); });

        shadow.querySelectorAll('input, select, textarea, button, fieldset, object, output').forEach(function (node) {
            node.removeAttribute('name');
            node.removeAttribute('form');
            node.disabled = true;
        });

        var walker = document.createTreeWalker(shadow, 4);
        var nodes = [];
        var symbols = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach(function (node) {
            // Inline character wrappers preserve the widget's per-letter effect.
            if (node.parentElement.closest('script, style, textarea, option')) return;
            var fragment = document.createDocumentFragment();
            Array.from(node.data).forEach(function (character) {
                var symbol = document.createElement('span');
                symbol.className = 'vanderlee-shadowtext-symbol';
                symbol.style.color = 'transparent';
                symbol.textContent = character;
                symbols.push(symbol);
                fragment.appendChild(symbol);
            });
            node.replaceWith(fragment);
        });

        layer.append(shadow, original);
        element.appendChild(layer);
        var position = {x: 0, y: 0};
        var lastFrame = -Infinity;

        function pixels(value) {
            var number = Number(value);
            if (Number.isFinite(number)) return number;
            if (adapter && adapter.pixels) return adapter.pixels(value);
            if (typeof root.px === 'function') return root.px(value, element);
            var probe = document.createElement('span');
            probe.style.cssText = 'all:unset;position:absolute;visibility:hidden';
            probe.style.width = value;
            if (!probe.style.width) return parseFloat(value) || 0;
            layer.appendChild(probe);
            try {
                return parseFloat(view.getComputedStyle(probe).width) || 0;
            } finally {
                probe.remove();
            }
        }

        function ease(fraction) {
            var amount = Math.abs(fraction);
            var result = amount;
            if (typeof options.easing === 'function') result = options.easing(amount);
            else if (options.easing && adapter) result = adapter.ease(options.easing, amount);
            else if (options.easing === 'swing') result = (1 - Math.cos(amount * Math.PI)) / 2;
            return fraction < 0 ? -result : result;
        }

        function render() {
            var range = Math.max(1, pixels(options.mouseRange));
            var distance = pixels(options.distance);
            var near = pixels(options.blurClose);
            var far = pixels(options.blurFar);
            layer.style.color = options.color;
            var color = view.getComputedStyle(layer).color;
            layer.style.removeProperty('color');
            // Keep opacity controlled by the dedicated options, as in the widget.
            color = color.replace(/^rgba\(([^,]+,[^,]+,[^,]+),[^)]+\)$/, 'rgb($1)');
            original.style.visibility = options.hideText ? 'hidden' : '';
            var layout = symbols.map(function (symbol) { return symbol.getBoundingClientRect(); });
            symbols.forEach(function (symbol, index) {
                var rect = layout[index];
                var x = options.axis === 'y' ? 0 : (rect.left + rect.width / 2 - position.x) / range;
                var y = options.axis === 'x' ? 0 : (rect.top + rect.height / 2 - position.y) / range;
                var magnitude = Math.hypot(x, y);
                var scale = Math.max(1, magnitude);
                var blend = ease(Math.min(1, magnitude));
                var blur = Math.max(0, near + (far - near) * blend);
                var opacity = options.opacityClose + (options.opacityFar - options.opacityClose) * blend;
                symbol.style.textShadow = ease(x / scale) * distance + 'px ' +
                    ease(y / scale) * distance + 'px ' + blur + 'px color-mix(in srgb, ' +
                    color + ' ' + opacity * 100 + '%, transparent)';
            });
        }

        function move(event) {
            position = {x: event.clientX, y: event.clientY};
            var now = view.performance.now();
            if (options.framerate > 0 && now - lastFrame < 1000 / options.framerate) return;
            lastFrame = now;
            render();
        }

        var api = {
            option: function (name, value) { options[name] = value; render(); },
            destroy: function () {
                document.removeEventListener('mousemove', move);
                layer.replaceWith.apply(layer, Array.from(original.childNodes));
                instances.delete(element);
            }
        };
        instances.set(element, api);
        document.addEventListener('mousemove', move);
        var rect = layer.getBoundingClientRect();
        position = {x: rect.left, y: rect.top};
        render();
        return api;
    }

    shadowtext.install = function ($) {
        $.widget('vanderlee.shadowtext', {
            options: defaults,
            _create: function () {
                var element = this.element;
                this.core = shadowtext(element[0], this.options, {
                    pixels: $.fn.px && function (value) { return element.px(value); },
                    ease: function (name, fraction) {
                        return $.easing[name] ? $.easing[name](fraction, fraction, 0, 1, 1) : fraction;
                    }
                });
            },
            _setOption: function (key, value) {
                $.Widget.prototype._setOption.call(this, key, value);
                this.core.option(key, value);
            },
            destroy: function () {
                this.core.destroy();
                return $.Widget.prototype.destroy.call(this);
            }
        });
    };

    if (typeof module === 'object' && module.exports) module.exports = shadowtext;
    else root.shadowtext = shadowtext;
    if (root.jQuery && root.jQuery.widget) shadowtext.install(root.jQuery);
})(typeof window === 'undefined' ? globalThis : window);
