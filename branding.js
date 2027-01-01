'use strict';

const SHARK_XMD_BRANDS = Object.freeze([
    '𝐒𝐇𝐀𝐑𝐊-𝐗𝐌𝐃',
    '𝗦𝗛𝗔𝗥𝗞-𝗫𝗠𝗗',
   'SHARK-XMD'
]);

function getSilvaMdBrand() {
    return SHARK_XMD_BRANDS[Math.floor(Math.random() * SHARK_XMD_BRANDS.length)];
}

module.exports = {
    SHARK_XMD_BRANDS,
    getSilvaMdBrand
};
