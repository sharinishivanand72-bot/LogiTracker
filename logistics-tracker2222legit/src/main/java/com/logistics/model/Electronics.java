package com.logistics.model;

public class Electronics extends DryGoods {

    private final boolean isFragile;

    public Electronics(String sku, double weight, boolean isFragile) {
        super(sku, weight);
        this.isFragile = isFragile;
    }

    public boolean isFragile() {
        return isFragile;
    }
}
