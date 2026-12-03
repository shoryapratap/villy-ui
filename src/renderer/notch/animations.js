window.VillyAnimations = (function () {
  function makeAnimatedEllipse(nm, color, startScale, endScale, startOp, endOp, dur) {
    return {
      ty: 'gr',
      nm,
      it: [
        {
          ty: 'el',
          d: 1,
          s: { a: 0, k: [40, 40] },
          p: { a: 0, k: [0, 0] },
        },
        {
          ty: 'st',
          c: { a: 0, k: color },
          o: {
            a: 1,
            k: [
              { t: 0, s: [startOp], e: [endOp] },
              { t: dur, s: [endOp] },
            ],
          },
          w: { a: 0, k: 3 },
          lc: 2,
          lj: 2,
        },
        {
          ty: 'tr',
          p: { a: 0, k: [0, 0] },
          a: { a: 0, k: [0, 0] },
          s: {
            a: 1,
            k: [
              { t: 0, s: [startScale, startScale], e: [endScale, endScale], i: { x: [0.2, 0.2], y: [1, 1] }, o: { x: [0.4, 0.4], y: [0, 0] } },
              { t: dur, s: [endScale, endScale] },
            ],
          },
          r: { a: 0, k: 0 },
          o: { a: 0, k: 100 },
        },
      ],
    };
  }

  const charge = {
    v: '5.9.0',
    fr: 60,
    ip: 0,
    op: 72,
    w: 64,
    h: 64,
    nm: 'charge',
    ddd: 0,
    assets: [],
    layers: [
      {
        ddd: 0,
        ind: 1,
        ty: 4,
        nm: 'ring',
        sr: 1,
        ks: {
          o: { a: 0, k: 100 },
          r: { a: 0, k: 0 },
          p: { a: 0, k: [32, 32, 0] },
          a: { a: 0, k: [0, 0, 0] },
          s: { a: 0, k: [100, 100, 100] },
        },
        shapes: [makeAnimatedEllipse('pulse', [0.204, 0.827, 0.6, 1], 45, 130, 90, 0, 72)],
        ip: 0,
        op: 72,
        st: 0,
      },
      {
        ddd: 0,
        ind: 2,
        ty: 4,
        nm: 'bolt',
        sr: 1,
        ks: {
          o: { a: 0, k: 100 },
          r: { a: 0, k: 0 },
          p: { a: 0, k: [32, 32, 0] },
          a: { a: 0, k: [0, 0, 0] },
          s: {
            a: 1,
            k: [
              { t: 0, s: [82, 82, 100], e: [108, 108, 100], i: { x: [0.2, 0.2, 0.2], y: [1, 1, 1] }, o: { x: [0.5, 0.5, 0.5], y: [0, 0, 0] } },
              { t: 36, s: [108, 108, 100], e: [82, 82, 100], i: { x: [0.2, 0.2, 0.2], y: [1, 1, 1] }, o: { x: [0.5, 0.5, 0.5], y: [0, 0, 0] } },
              { t: 72, s: [82, 82, 100] },
            ],
          },
        },
        shapes: [
          {
            ty: 'gr',
            nm: 'boltShape',
            it: [
              {
                ty: 'sh',
                d: 1,
                ks: {
                  a: 0,
                  k: {
                    i: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
                    o: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
                    v: [[3, -18], [-13, 2], [-1, 2], [-4, 18], [13, -2], [1, -2]],
                    c: true,
                  },
                },
              },
              { ty: 'fl', c: { a: 0, k: [0.204, 0.827, 0.6, 1] }, o: { a: 0, k: 100 } },
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        ip: 0,
        op: 72,
        st: 0,
      },
    ],
  };

  const battery = {
    v: '5.9.0',
    fr: 60,
    ip: 0,
    op: 72,
    w: 64,
    h: 64,
    nm: 'battery',
    ddd: 0,
    assets: [],
    layers: [
      {
        ddd: 0,
        ind: 1,
        ty: 4,
        nm: 'ring',
        sr: 1,
        ks: {
          o: { a: 0, k: 100 },
          r: { a: 0, k: 0 },
          p: { a: 0, k: [32, 32, 0] },
          a: { a: 0, k: [0, 0, 0] },
          s: { a: 0, k: [100, 100, 100] },
        },
        shapes: [makeAnimatedEllipse('amberRing', [0.984, 0.749, 0.141, 1], 115, 65, 80, 15, 72)],
        ip: 0,
        op: 72,
        st: 0,
      },
      {
        ddd: 0,
        ind: 2,
        ty: 4,
        nm: 'cell',
        sr: 1,
        ks: {
          o: {
            a: 1,
            k: [
              { t: 0, s: [95], e: [45] },
              { t: 36, s: [45], e: [95] },
              { t: 72, s: [95] },
            ],
          },
          r: { a: 0, k: 0 },
          p: { a: 0, k: [32, 32, 0] },
          a: { a: 0, k: [0, 0, 0] },
          s: { a: 0, k: [100, 100, 100] },
        },
        shapes: [
          {
            ty: 'gr',
            nm: 'body',
            it: [
              { ty: 'rc', d: 1, s: { a: 0, k: [24, 14] }, p: { a: 0, k: [-1, 0] }, r: { a: 0, k: 3 } },
              { ty: 'st', c: { a: 0, k: [0.984, 0.749, 0.141, 1] }, o: { a: 0, k: 100 }, w: { a: 0, k: 2.5 }, lc: 2, lj: 2 },
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
          {
            ty: 'gr',
            nm: 'fill',
            it: [
              { ty: 'rc', d: 1, s: { a: 0, k: [14, 7] }, p: { a: 0, k: [-3, 0] }, r: { a: 0, k: 1.5 } },
              { ty: 'fl', c: { a: 0, k: [0.984, 0.749, 0.141, 1] }, o: { a: 0, k: 90 } },
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        ip: 0,
        op: 72,
        st: 0,
      },
    ],
  };

  function makeGpu(isEco) {
    const c1 = isEco ? [0.204, 0.827, 0.6, 1] : [0.655, 0.545, 0.98, 1];
    const c2 = isEco ? [0.376, 0.647, 0.98, 1] : [0.204, 0.827, 0.6, 1];
    return {
      v: '5.9.0',
      fr: 60,
      ip: 0,
      op: 90,
      w: 64,
      h: 64,
      nm: isEco ? 'gpu-eco' : 'gpu-gaming',
      ddd: 0,
      assets: [],
      layers: [
        {
          ddd: 0,
          ind: 1,
          ty: 4,
          nm: 'orbitOuter',
          sr: 1,
          ks: {
            o: { a: 0, k: 85 },
            r: { a: 1, k: [{ t: 0, s: [0], e: [360] }, { t: 90, s: [360] }] },
            p: { a: 0, k: [32, 32, 0] },
            a: { a: 0, k: [0, 0, 0] },
            s: { a: 0, k: [100, 100, 100] },
          },
          shapes: [
            {
              ty: 'gr',
              nm: 'arc',
              it: [
                { ty: 'rc', d: 1, s: { a: 0, k: [30, 30] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 9 } },
                { ty: 'st', c: { a: 0, k: c1 }, o: { a: 0, k: 90 }, w: { a: 0, k: 2.5 }, lc: 2, lj: 2 },
                { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
              ],
            },
          ],
          ip: 0,
          op: 90,
          st: 0,
        },
        {
          ddd: 0,
          ind: 2,
          ty: 4,
          nm: 'core',
          sr: 1,
          ks: {
            o: { a: 0, k: 100 },
            r: { a: 1, k: [{ t: 0, s: [45], e: [-135] }, { t: 90, s: [-135] }] },
            p: { a: 0, k: [32, 32, 0] },
            a: { a: 0, k: [0, 0, 0] },
            s: {
              a: 1,
              k: [
                { t: 0, s: [80, 80, 100], e: [108, 108, 100] },
                { t: 45, s: [108, 108, 100], e: [80, 80, 100] },
                { t: 90, s: [80, 80, 100] },
              ],
            },
          },
          shapes: [
            {
              ty: 'gr',
              nm: 'diamond',
              it: [
                { ty: 'rc', d: 1, s: { a: 0, k: [13, 13] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 3 } },
                { ty: 'fl', c: { a: 0, k: c2 }, o: { a: 0, k: 95 } },
                { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
              ],
            },
          ],
          ip: 0,
          op: 90,
          st: 0,
        },
      ],
    };
  }

  return {
    charge,
    battery,
    gpuOn: makeGpu(false),
    gpuOff: makeGpu(true),
  };
})();
