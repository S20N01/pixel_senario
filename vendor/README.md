# Vendored libraries

| Library | Version | Source | Integrity |
|---|---|---|---|
| [three.js](https://threejs.org) | r128, `three.min.js` | cdnjs | `sha512-dLxUelApnYxpLt6K2iomGngnHO83iUvZytA3YjDUCjT0HDOHKXnVYdf3hU4JjM8uEhxf9nD1/ey98U3t2vZ0qQ==` |

Three.js is pinned on purpose. Later releases change colour management, which shifts the look of the painting, so
an upgrade is its own task with a before/after render comparison. The site reaches the library only through
`js/core/three.js`.
